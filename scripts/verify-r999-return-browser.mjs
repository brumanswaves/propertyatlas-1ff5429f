// Only use the synthetic rows produced by verify-r999-journey.mjs.
import "./verify-mobile-network.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const { chromium } = await import(process.env.EASY_ERF_PLAYWRIGHT_MODULE || "playwright");
const out = resolve(process.env.EASY_ERF_BROWSER_ARTIFACTS || "artifacts/r999-offline");
const { paid, awaitingDelivery, readySummary, ready, version } = JSON.parse(
  readFileSync(resolve(out, "synthetic-orders.json"), "utf8"),
);
const base = process.env.EASY_ERF_BROWSER_BASE_URL || "http://127.0.0.1:4173";
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.equal(paid.user_id, "22222222-2222-4222-8222-222222222222");
assert.equal(
  ready.payload.stripeCheckoutSessionId,
  paid.payload.livemode ? "cs_live_replacement" : "cs_test_isolated_journey",
);
assert.equal(ready.id, paid.id);
assert.equal(ready.review_content.combinedReviewVersionId, version.id);
const oldId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const oldRef = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const old = {
  ...readySummary,
  id: oldId,
  review_request_id: oldRef,
  payload: {
    ...readySummary.payload,
    clientReferenceId: oldRef,
    propertyReference: "Previous order for this plot",
  },
};
const reference = "EE-" + paid.id.slice(0, 8).toUpperCase();
const buyer = {
  id: paid.user_id,
  email: "buyer@example.invalid",
  role: "authenticated",
  aud: "authenticated",
  app_metadata: {},
  user_metadata: {},
  created_at: "2026-01-01T00:00:00Z",
};
const encode = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
const session = {
  user: buyer,
  access_token:
    encode({ alg: "HS256", typ: "JWT" }) +
    "." +
    encode({ sub: buyer.id, exp: 4102444800, role: buyer.role, aud: buyer.aud }) +
    ".fixture",
  refresh_token: "fixture",
  token_type: "bearer",
  expires_at: 4102444800,
  expires_in: 36000000,
};
const simulatePilot = paid.payload.livemode === true;
const ref = {
  owner: buyer.id,
  request: paid.review_request_id,
  parcel: paid.parcel_id,
  mode: simulatePilot ? "live" : "test",
  started: Date.now(),
};
const checks = [],
  failures = [];
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.EASY_ERF_BROWSER_EXECUTABLE,
});
try {
  for (const width of [390, 1280]) {
    const context = await browser.newContext({
      viewport: { width, height: width === 390 ? 844 : 960 },
      serviceWorkers: "block",
      hasTouch: width === 390,
    });
    let publicOpen = false;
    let rows = [old],
      rpcCalls = 0,
      listReads = 0;
    await context.addInitScript(
      ({ session, ref }) => {
        if (location.hostname !== "127.0.0.1") return;
        localStorage.setItem("sb-127-auth-token", JSON.stringify(session));
        if (!sessionStorage.getItem("fixture-init")) {
          sessionStorage.setItem("easy-erf:pending-checkout:v1", JSON.stringify(ref));
          sessionStorage.setItem("fixture-init", "true");
        }
      },
      { session, ref },
    );
    await context.route("**/*", async (route) => {
      const req = route.request(),
        url = new URL(req.url()),
        q = url.searchParams;
      const json = (body) => route.fulfill({ json: body });
      try {
        if (url.origin === base) {
          assert.equal(req.method(), "GET");
          return route.continue();
        }
        if (url.hostname !== "127.0.0.1") return route.abort();
        if (url.pathname === "/rest/v1/rpc/read_investigation_review") {
          assert.deepEqual(req.postDataJSON(), { p_order_id: ready.id, p_version_id: version.id });
          rpcCalls++;
          return json(version);
        }
        if (url.pathname === "/rest/v1/rpc/list_my_investigation_status") {
          assert.equal(req.method(), "POST");
          assert.deepEqual(req.postDataJSON(), {});
          listReads++;
          assert.doesNotMatch(
            JSON.stringify(rows),
            /review_content|review_context|pdf_storage_path|customerEmail|customerNotification|stripeCheckoutSessionId/,
          );
          return json(rows);
        }
        if (
          url.pathname === "/functions/v1/easy-erf-r999-checkout" &&
          req.method() === "POST" &&
          req.postDataJSON()?.action === "public_status"
        ) {
          assert.deepEqual(req.postDataJSON(), { action: "public_status" });
          return json({ ok: true, available: publicOpen });
        }
        if (simulatePilot && url.pathname === "/functions/v1/easy-erf-r999-checkout") {
          assert.equal(req.method(), "POST");
          assert.deepEqual(req.postDataJSON(), {
            action: publicOpen ? "public_availability" : "pilot_availability",
            parcelId: paid.parcel_id,
          });
          return json({
            ok: true,
            available: true,
            ownerId: buyer.id,
            parcelId: paid.parcel_id,
            ...(publicOpen
              ? { property: paid.payload.propertyReference }
              : {
                  property: paid.payload.propertyReference.split(" · csg:")[0],
                  remainingMs: 600000,
                }),
          });
        }
        assert.equal(req.method(), "GET");
        if (url.pathname.startsWith("/auth/v1/")) return json(buyer);
        if (url.pathname === "/rest/v1/report_orders") {
          assert.equal(q.get("user_id"), "eq." + buyer.id);
          assert.equal(q.get("provider"), "eq.stripe");
          const cols = q.get("select").split(",");
          assert.ok(!cols.includes("*"));
          assert.deepEqual(q.getAll("id"), ["eq." + ready.id]);
          return json([ready]);
        }
        if (url.pathname.startsWith("/rest/v1/"))
          return json(url.pathname.endsWith("/user_roles") ? { role: "admin" } : []);
        assert.fail("Unexpected endpoint " + url.pathname);
      } catch (err) {
        failures.push(String(err));
        return route.abort();
      }
    });
    const page = await context.newPage();
    page.on("pageerror", (err) => failures.push(err.message));
    page.setDefaultTimeout(12500);
    const pass = (msg) => {
      assert.deepEqual(failures, []);
      checks.push(width + "px " + msg);
      console.log("PASS", checks.at(-1));
    };
    const fits = async () =>
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
        "Horizontal overflow",
      );
    const screenshot = async (name) => {
      await fits();
      await page.screenshot({ path: resolve(out, name + "-" + width + ".png"), fullPage: true });
    };
    try {
      await page.goto(base + "/pricing?parcelId=" + paid.parcel_id);
      await page
        .getByText(/Paid orders are closed/)
        .first()
        .waitFor();
      assert.equal(
        await page.getByRole("button", { name: /Investigate this property for me/ }).count(),
        0,
      );
      await fits();
      pass("checkout closed with a valid plot");
      if (simulatePilot) {
        await page.goto(base + "/pricing?source=pilot&parcelId=" + paid.parcel_id);
        await page.getByText(/Private invitation/).waitFor();
        const order = page.getByRole("button", { name: /Investigate this property for me/ });
        assert.equal(await order.isDisabled(), true);
        await page.getByRole("button", { name: /Overall Property Check/ }).click();
        await page.getByRole("checkbox").check();
        assert.equal(await order.isEnabled(), true);
        await screenshot("invited");
        pass("private invitation shows verified plot and requires manual consent");
        publicOpen = true;
        await page.goto(base + "/pricing?parcelId=" + paid.parcel_id);
        await page.getByText(/One property · R999 once off/).waitFor();
        await page.getByText(paid.payload.propertyReference, { exact: true }).waitFor();
        assert.equal(await page.getByText(/Private invitation/).count(), 0);
        assert.equal(await order.isDisabled(), true);
        await page.getByRole("button", { name: /Overall Property Check/ }).click();
        await page.getByRole("checkbox").check();
        assert.equal(await order.isEnabled(), true);
        await screenshot("public");
        pass(
          "Public signed-in checkout opens for the verified plot without invitation and requires consent",
        );
        publicOpen = false;
      }
      await page.goto(base + "/orders?payment=received");
      const status = page
        .locator('[role="status"]')
        .filter({ hasText: /match this checkout|Test order|Payment recorded/ });
      const refresh = page.getByRole("button", { name: "Check status again" });
      const unmatched = async () => {
        await status.getByText(/could not match this checkout/).waitFor();
        assert.doesNotMatch(await status.innerText(), /EE-AAAAAAAA|Payment recorded/);
      };
      await unmatched();
      await page.getByText("Previous order for this plot").waitFor();
      await screenshot("waiting");
      pass("earlier purchase of same erf is never presented as current");
      const reload = async (data) => {
        const count = listReads;
        rows = data;
        await refresh.click();
        await status.waitFor();
        assert.ok(listReads > count);
      };
      for (const bad of [
        { price_cents: 500 },
        { payload: { ...paid.payload, livemode: !simulatePilot } },
        { parcel_id: "different" },
      ]) {
        await reload([old, { ...paid, ...bad }]);
        await unmatched();
      }
      await reload([paid, { ...paid, id: oldId }]);
      await unmatched();
      pass("wrong price, mode, plot and duplicate matches blocked");
      await reload([old, paid]);
      await status.getByText(simulatePilot ? /Payment recorded · R999/ : /Test order/).waitFor();
      assert.ok((await status.innerText()).includes(reference));
      assert.doesNotMatch(
        await page.locator("body").innerText(),
        simulatePilot
          ? /Test order · no live payment/i
          : /Payment is confirmed and this property|Payment received/i,
      );
      const bounds = await refresh.boundingBox();
      assert.ok(
        bounds && bounds.y >= 0 && bounds.y + bounds.height <= page.viewportSize().height,
        "Status and action should fit on the initial screen",
      );
      const how = page.locator("summary").filter({ hasText: "How the investigation works" });
      await how.click();
      await page.getByText("Human reviewer checks the file", { exact: true }).waitFor();
      await how.click();
      await screenshot("matched");
      pass("delayed payment refresh matches exact order and distinguishes the payment mode");
      await reload([old, awaitingDelivery]);
      await status.getByText("Your investigation is underway.").waitFor();
      assert.equal(
        await page.getByRole("button", { name: "Open this report", exact: true }).count(),
        0,
      );
      assert.ok(
        !(await page.locator("body").innerText()).includes(version.edited_brief.bottomLine),
      );
      pass("approved but undelivered work only shows progress");
      await reload([old, readySummary]);
      assert.equal(rpcCalls, 0);
      await screenshot("ready");
      await page.getByRole("button", { name: "Open this report", exact: true }).click();
      const report = page.getByRole("region", { name: "Opened finished report" });
      const see = async () => {
        await report.getByText(version.edited_brief.bottomLine, { exact: false }).first().waitFor();
        await fits();
        assert.equal(new URL(page.url()).searchParams.get("report"), ready.id);
      };
      await see();
      await screenshot("delivered");
      await page.reload();
      await see();
      await page.getByRole("button", { name: "Back to reports", exact: true }).first().click();
      await page.getByRole("button", { name: new RegExp("Open order " + reference) }).click();
      await see();
      assert.ok(rpcCalls >= 3);
      pass("approved report opens, survives reload and reopens from the account");
      await page.evaluate(() => sessionStorage.removeItem("easy-erf:pending-checkout:v1"));
      await page.goto(base + "/orders?payment=received");
      await unmatched();
      pass("missing browser reference cannot confirm payment");
    } catch (error) {
      console.error(failures, (await page.locator("body").innerText()).slice(0, 980));
      await page.screenshot({ path: resolve(out, "failure-" + width + ".png") });
      throw error;
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  writeFileSync(
    resolve(out, "checkout-return.json"),
    JSON.stringify(
      {
        checks,
        failures,
        limits:
          "Loopback production build, synthetic PostgreSQL outputs, intercepted API. No hardware, real customer, Stripe or delivery.",
      },
      null,
      2,
    ),
  );
}
