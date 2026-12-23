import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import "./verify-mobile-network.mjs";
const { chromium } = await import(process.env.EASY_ERF_PLAYWRIGHT_MODULE || "playwright");

// This operates the built app, but never sends a request to a real backend.
const baseUrl = process.env.EASY_ERF_BROWSER_BASE_URL || "http://127.0.0.1:4173";
assert.equal(new URL(baseUrl).hostname, "127.0.0.1");
const artifacts = resolve(process.env.EASY_ERF_BROWSER_ARTIFACTS || "artifacts/founder-fulfillment");
await mkdir(artifacts, { recursive: true });
const sha = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const dirty = execFileSync("git", ["status", "--porcelain", "--untracked-files=no"], { encoding: "utf8" }).trim();
const A = "33333333-3333-4333-8333-333333333333";
const B = "11111111-1111-4111-8111-111111111111";
const LEGACY = "55555555-5555-4555-8555-555555555555";
const parcel = "csg:lpi:c03400140000157000000";
const property = "Erf 1570, synthetic founder fixture";
const email = "founder@example.invalid";
const user = { id: B, email: "fixture-founder@example.invalid", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const session = { access_token: `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: B, exp: 4102444800, role: "authenticated", aud: "authenticated" })}.fixture-only`, refresh_token: "fixture-only", expires_at: 4102444800, expires_in: 36000000, token_type: "bearer", user };
let activeUser = user;
const checklistIds = ["parcel_identity", "cadastral_evidence", "ownership_title", "zoning_planning", "property_checks", "market_evidence", "strategy_calculations", "site_potential", "reviewed_report"];
function report(label) {
  return { bottomLine: label, known: ["Fixture known"], potential: ["Fixture potential"], risks: ["Fixture risk"], unknowns: ["Fixture unknown"], nextSteps: ["Fixture next"],
    investigationChecklist: Object.fromEntries(checklistIds.map((id) => [id, "complete"])) };
}
const rows = [
  { id: A, review_content: report("Persisted report A"), payload: { propertyReference: property, customerEmail: email, livemode: false } },
  { id: B, review_content: report("Persisted report B"), payload: { propertyReference: "Erf 1570, different fixture", customerEmail: "other@example.invalid", livemode: false } },
  { id: LEGACY, parcel_id: null, review_focus: null, review_content: null, payload: { propertyReference: "1570", customerEmail: "legacy@example.invalid", livemode: false } },
].map((row) => ({ user_id: B, parcel_id: parcel, report_type: "human_review", provider: "stripe", status: "ready", status_enum: "ready", price_cents: 99900, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z", review_content_updated_at: null, review_focus: "property_check", ...row }));
for (const row of rows) {
  row.payload.privateProbe = `PRIVATE_PAYLOAD_${row.id}`;
  row.review_context = `PRIVATE_CONTEXT_${row.id}`;
  if (row.review_content) row.review_content.privateProbe = `PRIVATE_REPORT_${row.id}`;
}
rows[2].review_content = report("PRIVATE_LEGACY_REPORT");
const detailReads = [];
const summaryReads = [];
let detailFailure = null;
let delayedDetail = null;
let queueFailure = false;
let investigatorDirectoryFailure = false;
function queueMetadata(row) {
  const content = row.review_content;
  const hasText = (value) => typeof value === "string" && Boolean(value.trim());
  return {
    id: row.id, parcel_id: row.parcel_id, report_type: row.report_type,
    status: row.status, status_enum: row.status_enum, provider: row.provider,
    price_cents: row.price_cents, created_at: row.created_at, updated_at: row.updated_at,
    completed_at: row.completed_at ?? null,
    payment_mode: row.payload.livemode === true ? "LIVE" : row.payload.livemode === false ? "TEST" : "UNKNOWN",
    has_property_reference: typeof row.payload.propertyReference === "string" && /[a-z]/i.test(row.payload.propertyReference),
    has_review_focus: hasText(row.review_focus),
    has_report_content: Boolean(content && (hasText(content.bottomLine) ||
      ["known", "potential", "risks", "unknowns", "nextSteps"].some((key) => Array.isArray(content[key]) && content[key].some(hasText)))),
  };
}
const requests = [];
const failures = [];
const checks = [];
const navigationChecks = [];
const networkResponses = [];
const responseSettlements = [];
const assignmentRequests = [];
const onboardingRequests = [];
const mapRequests = [];
const checksPatches = [];
let allowChecksAcknowledgement = false;
let acknowledgedProjection = null;
let acknowledgedReads = 0;
function investigationSnapshot(id) {
  const row = rows.find((entry) => entry.id === id);
  assert.ok(row, "Shared investigation read requires the selected complete order UUID");
  return { schemaVersion: 1, orderId: id, customerId: row.user_id, parcelId: parcel,
    revision: id === A ? 1 + checksPatches.length : 1, canWork: true, canApprove: true,
    assets: [], siteProject: null,
    userData: { erfNumber: "1570",
      normalizedParcel: { id: parcel, source: "manual", sourceLabel: "Synthetic recorded fixture",
        erfNumber: "1570", portion: "0", coordinates: { lng: 24.84226, lat: -34.17924 },
        knownFields: [], missingFields: [] },
      parcelRing: [[24.8421, -34.1791], [24.8424, -34.1791], [24.8424, -34.1794], [24.8421, -34.1794]],
      investigationWork: { property_checks: {
        source: "Synthetic recorded source", checkedAt: "2026-01-01T00:00:00.000Z",
        result: activeUser.id === user.id ? row.review_content.bottomLine : "OTHER ACCOUNT ONLY",
        reason: "Synthetic investigation relevance", limitation: "Synthetic remaining check", disposition: "reviewed",
      } },
      ...(id === A && acknowledgedProjection ? { easyErfInvestigation: acknowledgedProjection } : {}),
    },
  };
}
const WORKER = "77777777-7777-4777-8777-777777777777";
const selectionAtRequest = new WeakMap();
let notification = { ok: true, emailAccepted: true };
const browser = await chromium.launch({ headless: true, executablePath: process.env.EASY_ERF_CHROMIUM_PATH || undefined, channel: process.env.EASY_ERF_BROWSER_CHANNEL || undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, hasTouch: true, serviceWorkers: "block" });
await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
await context.addInitScript(({ session }) => {
  // Local build uses a reserved .invalid URL; other keys support existing CI builds.
  for (const key of ["sb-127-auth-token", "sb-fixture-auth-token", "sb-easyerf-auth-token", "sb-xiqpfhsdlvwrwhclonsg-auth-token"]) {
    localStorage.setItem(key, JSON.stringify(session));
  }
}, { session });
await context.route("**/*", async (route) => {
  const request = route.request();
  const url = new URL(request.url());
  const json = (body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  if (url.hostname === "api.mapbox.com" && url.pathname.includes("/styles/")) {
    mapRequests.push(url.pathname);
    return json({ version: 8, sources: {}, layers: [{ id: "synthetic-background", type: "background", paint: { "background-color": "#467b60" } }] });
  }
  if (url.pathname === "/api/admin/support") {
    assert.equal(request.headers().authorization, `Bearer ${session.access_token}`);
    if (request.method() === "POST") {
      const body = request.postDataJSON();
      onboardingRequests.push(body);
      if (body.action === "invite-investigator" && body.email === "existing@example.invalid") {
        return json({ success: true, outcome: "existing_customer", customer: {
          id: B, fullName: "Existing Customer", email: body.email, accessKind: "customer",
        } });
      }
      if (body.action === "grant-existing-investigator") {
        return json({ success: true, outcome: "already_investigator", investigator: {
          id: B, fullName: "Existing Customer", email: body.email, status: "active",
          invitedAt: null, activatedAt: "2026-09-12T12:00:00Z", roleGrantedAt: "2026-09-12T12:00:00Z",
        } });
      }
      assert.deepEqual(body, {
        action: "invite-investigator",
        name: "New Investigator",
        email: "new-investigator@example.invalid",
      });
      return json({ success: true, outcome: "invited", investigator: {
        id: "88888888-8888-4888-8888-888888888888", fullName: body.name, email: body.email,
        status: "invited", invitedAt: "2026-09-12T12:00:00Z", activatedAt: null,
        roleGrantedAt: "2026-09-12T12:00:00Z",
      } });
    }
    assert.equal(request.method(), "GET");
    const mode = url.searchParams.get("mode");
    if (mode === "investigators" && investigatorDirectoryFailure) {
      return route.fulfill({ status: 503, json: { success: false, error: "Synthetic directory unavailable" } });
    }
    if (mode === "investigators") return json({ success: true, investigators: [
      { id: WORKER, fullName: "Synthetic Investigator", email: "investigator@example.invalid", status: "active", invitedAt: null, activatedAt: "2026-09-01T00:00:00Z", roleGrantedAt: "2026-09-01T00:00:00Z" },
      { id: "88888888-8888-4888-8888-888888888888", fullName: "Pending Reviewer", email: "pending@example.invalid", status: "invited", invitedAt: "2026-09-12T00:00:00Z", activatedAt: null, roleGrantedAt: "2026-09-12T00:00:00Z" },
    ] });
    if (mode === "investigator-search") {
      assert.equal(url.searchParams.get("q"), "Synthetic Investigator");
      return json({ success: true, investigators: [
        { id: WORKER, fullName: "Synthetic Investigator", email: "investigator@example.invalid", status: "active", invitedAt: null, activatedAt: "2026-09-01T00:00:00Z", roleGrantedAt: "2026-09-01T00:00:00Z" },
      ] });
    }
    if (mode === "search") return json({ success: true, users: [
      { id: B, fullName: "Customer account", email: "customer@example.invalid", accessKind: "customer", savedPropertyCount: 1, reportOrderCount: 1 },
      { id: WORKER, fullName: "Synthetic Investigator", email: "investigator@example.invalid", accessKind: "investigator", savedPropertyCount: 0, reportOrderCount: 0 },
    ] });
    assert.fail(`Unexpected Founder Support mode: ${mode}`);
  }
  if (url.pathname === "/rest/v1/rpc/assign_order_investigator") {
    const body = request.postDataJSON();
    assert.equal(new URL(request.frame().url()).hash, `#order-${A}`);
    assert.deepEqual(body, { p_order_id: A, p_worker_id: WORKER, p_can_approve: false, p_revoke: false });
    assignmentRequests.push(body);
    return json({ ok: true });
  }
  if (url.pathname.startsWith("/auth/v1/")) return json(activeUser);
  if (url.pathname === "/rest/v1/rpc/patch_order_investigation") {
    assert.ok(allowChecksAcknowledgement, "No investigation writes outside the explicit Checks save");
    assert.equal(activeUser.id, user.id);
    assert.equal(new URL(request.frame().url()).hash, `#order-${A}`);
    const body = request.postDataJSON();
    assert.equal(body.p_order_id, A);
    assert.equal(body.p_expected_revision, 1 + checksPatches.length);
    assert.deepEqual(Object.keys(body.p_patch), ["easyErfInvestigation"]);
    const projection = body.p_patch.easyErfInvestigation;
    assert.equal(projection.parcelId, parcel);
    assert.deepEqual(projection.investigation.acknowledgedTaskIds, ["property-checks"]);
    assert.equal(projection.identityStatus, "none");
    assert.equal(projection.sgDiagramAttachmentCount, 0);
    assert.equal(projection.planning.userConfirmedZoneCode, null);
    checksPatches.push(body);
    acknowledgedProjection = structuredClone(projection);
    return json(investigationSnapshot(A));
  }
  if (["/rest/v1/rpc/read_order_investigation", "/rest/v1/rpc/read_investigation_review"].includes(url.pathname)) {
    const { p_order_id: id } = request.postDataJSON();
    assert.equal(new URL(request.frame().url()).hash, `#order-${id}`);
    const row = rows.find((entry) => entry.id === id);
    assert.ok(row, "Shared investigation read requires the selected complete order UUID");
    if (url.pathname.endsWith("read_investigation_review")) return json(null);
    if (id === A && acknowledgedProjection) acknowledgedReads += 1;
    return json(investigationSnapshot(id));
  }
  if (url.pathname === "/rest/v1/rpc/list_easy_erf_founder_queue") {
    assert.equal(request.method(), "POST");
    assert.deepEqual(request.postDataJSON(), { p_limit: 100 });
    if (queueFailure) return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "fixture queue unavailable" }) });
    const response = rows.map(queueMetadata);
    const serialized = JSON.stringify(response);
    for (const forbidden of ["PRIVATE_", "customerEmail", "review_content", "review_context", "payload", "customerNotification"]) {
      assert.ok(!serialized.includes(forbidden), `Queue response leaked ${forbidden}`);
    }
    summaryReads.push({ count: response.length, keys: Object.keys(response[0]) });
    return json(response);
  }
  if (url.pathname.startsWith("/rest/v1/")) {
    if (request.method() !== "GET" && request.method() !== "HEAD") {
      failures.push(`Unexpected data mutation: ${url.pathname}`);
      return route.abort();
    }
    if (url.pathname.endsWith("/user_roles")) return json([{ role: "admin" }]);
    if (url.pathname.endsWith("/report_orders")) {
      const ids = url.searchParams.getAll("id");
      const match = ids.length === 1 && /^eq\.([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.exec(ids[0]);
      assert.ok(match, "Report details require exactly one full UUID filter, never a bulk read");
      assert.equal(url.searchParams.get("provider"), "eq.stripe");
      for (const key of url.searchParams.keys()) assert.ok(["select", "id", "provider"].includes(key), `Unexpected detail query key ${key}`);
      const id = match[1].toLowerCase();
      const selectedHash = new URL(request.frame().url()).hash;
      selectionAtRequest.set(request, selectedHash);
      assert.equal(selectedHash, `#order-${id}`, "Detailed read must match the deliberately selected order");
      detailReads.push({ id, selectedHash, select: url.searchParams.get("select") });
      if (detailFailure === id) return route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ message: "fixture read denied" }) });
      const row = rows.find((entry) => entry.id === id);
      const columns = url.searchParams.get("select")?.split(",");
      assert.ok(columns?.length && !columns.includes("*"), "Details must use an explicit projection");
      // Honor the actual projection, rather than returning an unrestricted fixture.
      const result = row ? Object.fromEntries(columns.map((key) => [key, structuredClone(row[key] ?? null)])) : null;
      if (result && activeUser.id !== user.id) result.review_content = report("OTHER ACCOUNT ONLY");
      if (delayedDetail?.id === id) {
        const pending = delayedDetail;
        pending.started();
        await pending.gate;
        try { await json(request.headers().accept?.includes("object+json") ? result : result ? [result] : []); }
        finally { pending.finished(); }
        return;
      }
      return json(request.headers().accept?.includes("object+json") ? result : result ? [result] : []);
    }
    return json(request.headers().accept?.includes("object+json") ? null : []);
  }
  if (url.pathname === "/functions/v1/easy-erf-r999-checkout") {
    assert.deepEqual(request.postDataJSON(), { action: "public_status" });
    return json({ok:true, available:true});
  }
  if (url.pathname.startsWith("/functions/v1/")) {
    const body = request.postDataJSON();
    requests.push({ endpoint: url.pathname, ...body });
    const row = rows.find((entry) => entry.id === body.orderId);
    assert.ok(row, "Every write must target a complete fixture UUID");
    if (url.pathname.endsWith("/easy-erf-founder-fulfillment")) {
      row.status = row.status_enum = body.action === "mark_ready" ? "ready" : body.action === "mark_failed" ? "failed" : "processing";
      row.updated_at = new Date(Date.now() + requests.length).toISOString();
      return json({ ok: true, notification });
    }
    if (url.pathname.endsWith("/easy-erf-founder-review-content")) {
      if (body.action === "save_report") Object.assign(row.review_content, body.content);
      if (body.action === "save_checklist") row.review_content.investigationChecklist = body.checklist;
      row.review_content_updated_at = new Date(Date.now() + requests.length).toISOString();
      return json({ ok: true });
    }
    failures.push(`Unexpected fixture function: ${url.pathname}`);
    return route.abort();
  }
  if (url.origin === new URL(baseUrl).origin) return route.continue();
  // Fonts, telemetry, imagery and all other external traffic are blocked.
  return route.abort();
});
const page = await context.newPage();
page.on("pageerror", (error) => failures.push(error.message));
page.on("response", (response) => {
  const path = new URL(response.url()).pathname;
  if (!["/rest/v1/rpc/list_easy_erf_founder_queue", "/rest/v1/report_orders"].includes(path)) return;
  responseSettlements.push((async () => {
    let body;
    try { body = await response.json(); } catch { return; } // Aborted reads deliver no body.
    const text = JSON.stringify(body);
    const id = path.endsWith("/report_orders") ? new URL(response.url()).searchParams.get("id")?.slice(3) : null;
    if (response.ok()) {
      if (!id) {
        assert.ok(!text.includes("PRIVATE_"), "Actual queue response contained private fixture content");
        for (const row of body) assert.deepEqual(Object.keys(row).sort(), Object.keys(queueMetadata(rows[0])).sort());
      } else {
        assert.equal(selectionAtRequest.get(response.request()), `#order-${id}`);
        const result = Array.isArray(body) ? body[0] : body;
        if (result) assert.equal(result.id, id);
        for (const other of rows.filter((row) => row.id !== id)) {
          for (const prefix of ["PRIVATE_PAYLOAD_", "PRIVATE_CONTEXT_", "PRIVATE_REPORT_"]) {
            assert.ok(!text.includes(prefix + other.id), "Actual detail response leaked a nonselected private sentinel");
          }
        }
        if (id !== LEGACY) assert.ok(!text.includes("PRIVATE_LEGACY_REPORT"));
      }
    }
    networkResponses.push({ path, status: response.status(), id, received: true, privateBoundaryPassed: true });
  })().catch((error) => { failures.push(error.stack || String(error)); }));
});
async function broadcastAuth(nextSession) {
  activeUser = nextSession?.user ?? null;
  await page.evaluate((value) => {
    for (const key of ["sb-127-auth-token", "sb-fixture-auth-token", "sb-easyerf-auth-token", "sb-xiqpfhsdlvwrwhclonsg-auth-token"]) {
      if (value) localStorage.setItem(key, JSON.stringify(value));
      else localStorage.removeItem(key);
      const channel = new BroadcastChannel(key);
      channel.postMessage({ event: value ? "SIGNED_IN" : "SIGNED_OUT", session: value });
      channel.close();
    }
  }, nextSession);
}
async function check(name, fn) { await fn(); checks.push(name); console.log(`PASS ${name}`); }
const identity = () => page.locator('header[aria-label="Selected order identity"]');
const workbench = () => page.getByRole("region", { name: "Exact order workbench" });
async function sourceEditor() {
  const summary = page.getByText("Record checks, unavailable evidence and limitations", { exact: true });
  await summary.waitFor();
  if (!(await summary.locator("..").evaluate((details) => details.open))) await summary.click();
  return page.getByRole("textbox", { name: "Actual result and findings", exact: true });
}
async function scrollPageBy(amount) {
  // A viewport resize can leave the pointer outside the new window. Use the
  // page gutter, not a textarea's independent scrolling surface.
  await page.mouse.move(4, page.viewportSize().height / 2);
  await page.mouse.wheel(0, amount);
}
async function open(id) {
  await page.goto(`${baseUrl}/admin/fulfillment#order-${id}`);
  await workbench().waitFor();
  assert.equal(await workbench().getAttribute("data-order-id"), id);
}
async function keyboardReach(locator) {
  // Prove the control participates in the real tab order, without JS focus/click.
  for (let step = 0; step < 80; step++) {
    if (await locator.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  assert.fail("Navigation control was not reachable by keyboard");
}
async function reopen(id) {
  await page.getByRole("button", { name: "Reopen this exact report", exact: true }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.waitFor();
  const text = await dialog.innerText();
  for (const value of [id, id === A ? property : "different fixture", id === A ? email : "other@example.invalid", parcel, "TEST", "return to investigation status"]) assert.ok(text.includes(value), value);
  await dialog.getByRole("button", { name: "Reopen this exact report", exact: true }).click();
  await page.getByRole("button", { name: "Mark this exact report ready", exact: true }).waitFor();
}
async function verifyPaymentDesk() {
  await check("admin payment status, refresh, recovery, delivery and exact paid order at phone and desktop widths", async () => {
    const before = requests.length;
    const original = structuredClone(rows[0]);
    const admin = await context.newPage();
    admin.setDefaultTimeout(9500);
    admin.on("pageerror", (error) => failures.push(error.message));
    let unavailable = false, endpointFailed = false;
    await admin.route("**/functions/v1/easy-erf-founder-launch-readiness", async (route) => {
      assert.deepEqual(route.request().postDataJSON(), {});
      const checks = ["checkout-mode", "stripe-key-mode", "accepted-payment-link", "payment-return-url", "webhook-secret-present", "webhook-endpoint", "stripe-account-capability", "stripe-account-identity", "stripe-business-name", "stripe-business-url", "stripe-business-profile", "live-disarmed", "webhook-signature-match"].map((id) => ({
        id, label: id, detail: id === "live-disarmed" ? "Keep it OFF" : "Synthetic check",
        blocking: true, inspectable: id !== "webhook-signature-match",
        status: id === "live-disarmed" || (endpointFailed && id === "webhook-endpoint") ? "fail" : id === "webhook-signature-match" ? "unknown" : "pass",
      }));
      return route.fulfill({ json: { ok: true, observedAt: new Date().toISOString(), requestId: A,
        checkoutMode: "live", checkoutAccess: "public", liveArmed: true, liveCheckoutGateOpen: true,
        inspectablePreflightPassed: false, readyForControlledSignatureTest: false, checks } });
    });
    await admin.route("**/rest/v1/report_orders?*", async (route) => {
      const url = new URL(route.request().url());
      if (url.searchParams.has("id")) return route.fallback();
      assert.equal(route.request().method(), "GET");
      if (unavailable) return route.fulfill({ status: 403, json: {message:"Fixture unavailable"} });
      const columns = url.searchParams.get("select").split(",");
      assert.ok(!columns.some(key => ["*", "payload", "review_content", "review_context"].includes(key)));
      const data = rows.map((row) => Object.fromEntries(columns.map((key) => {
        const [alias, field] = key.split(/:payload->>?/);
        return [alias, (field ? row.payload[field] : row[alias]) ?? null];
      })));
      return route.fulfill({ headers: { "content-range": "0-2/3" }, json: data });
    });
    const priority = admin.locator("[data-done-for-you-admin-priority]");
    const refresh = () => priority.getByRole("button", { name: "Refresh payments" }).click();
    try {
      await admin.clock.install();
      await admin.goto(`${baseUrl}/admin/launch-readiness`);
      await admin.getByText("Public R999 checkout is on").waitFor();
      assert.doesNotMatch(await admin.locator("main").innerText(), /blocked|keep it off/i);
      await admin.getByText("PASSED", { exact:true }).waitFor();
      await admin.screenshot({ path: resolve(artifacts,"payment-checks.png") });
      endpointFailed = true;
      await admin.getByRole("button", {name:"Run preflight"}).click();
      await admin.getByText(/Some settings failed/).waitFor();
      await admin.getByText("fail", {exact:true}).waitFor();
      rows[0].status = rows[0].status_enum = "paid";
      await admin.getByText("View paid investigations").click();
      await priority.getByText(/No confirmed live/).waitFor();
      await priority.getByText("Public R999 checkout is on").waitFor();
      assert.ok(!(await priority.innerText()).includes(email));
      rows[0].payload = {...rows[0].payload, orderKind:"easy_erf_investigation", paymentStatus:"paid", currency:"zar", livemode:true, clientReferenceId:B};
      await refresh();
      await priority.getByText("Payment details need checking").waitFor();
      rows[0].review_request_id = B;
      await admin.clock.fastForward(61000);
      await priority.getByText("R999 paid · Waiting to start").waitFor();
      for (const [status, label] of [["fulfilling","In progress"],["failed","Needs recovery"],["complete","Delivered investigations"]]) {
        rows[0].status_enum = status;
        await refresh();
        await priority.getByText(new RegExp(label)).first().waitFor();
      }
      unavailable = true;
      await refresh();
      await priority.getByText(/Payments could not be loaded/).waitFor();
      assert.doesNotMatch(await priority.innerText(), /No confirmed live|0 to work on/);
      unavailable = false;
      rows[0].status_enum = "paid";
      await refresh();
      await priority.getByText("R999 paid · Waiting to start").waitFor();
      assert.ok((await priority.innerText()).includes(email));
      assert.ok((await priority.innerText()).includes("SAST"));
      assert.ok(!(await priority.innerText()).includes("other@example.invalid"));
      const start = priority.getByRole("link", { name:"Start investigation" });
      assert.equal(await start.getAttribute("href"), `/admin/fulfillment#order-${A}`);
      for (const width of [1440, 390]) {
        await admin.setViewportSize({ width, height: 950 });
        await priority.scrollIntoViewIfNeeded();
        const primary = await priority.boundingBox();
        const diagnostics = await admin.locator("#overview").boundingBox();
        assert.ok(primary.y < diagnostics.y);
        assert.ok(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        await priority.getByRole("link", { name: "Open investigation queue" }).click({ trial: true });
        await priority.screenshot({ path: resolve(artifacts, `admin-priority-${width}.png`) });
      }
      await start.click();
      await admin.getByRole("button", {name:"Start this investigation",exact:true}).waitFor();
      assert.equal(new URL(admin.url()).hash, `#order-${A}`);
      await admin.getByText("3. Review and deliver").waitFor();
      assert.ok(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await admin.getByText("Customer request and context", {exact:true}).click();
      await admin.getByText("Customer emphasis", {exact:true}).waitFor();
      await admin.getByText(/Ordered .*02:00 SAST/).waitFor();
      const button = await admin.getByRole("button", {name:"Start this investigation", exact:true}).boundingBox();
      assert.ok(button && button.y + button.height < 950, "Start fits below the expanded brief");
      await admin.screenshot({ path: resolve(artifacts,"selected-order.png"), fullPage:true });
      await admin.goto(`${baseUrl}/investigator`);
      await admin.locator("[data-up-next-investigation]").getByText("LIVE", {exact:true}).waitFor();
      await admin.getByText("Test and unverified orders", {exact:true}).waitFor();
      assert.equal(requests.length, before);
    } finally {
      rows[0] = original;
      await admin.close();
    }
  });
}
try {
  if (process.argv.includes("--payments-only")) {
    await verifyPaymentDesk();
  } else {
  await page.goto(`${baseUrl}/admin/fulfillment`);
  await page.getByRole("heading", { name: "Investigator Dashboard" }).waitFor();
  await page.getByRole("button", { name: "View delivered report", exact: true }).first().waitFor();
  await check("compact read-only queue, including legacy cards", async () => {
    await page.getByText(/Legacy-format orders, excluded/).click();
    assert.equal(await page.locator("main input, main textarea, main select").count(), 0);
    const buttons = await page.locator("main button").allTextContents();
    assert.ok(buttons.every((text) => ["View delivered report", "Refresh queue"].includes(text.trim())));
    assert.equal(requests.length, 0);
    assert.equal(detailReads.length, 0, "Opening or expanding the queue must not retrieve any report body");
    assert.ok(summaryReads.length > 0);
    assert.ok(!(await page.locator("main").innerText()).includes("PRIVATE_"));
    await page.screenshot({ path: resolve(artifacts, "queue-desktop.png"), fullPage: true });
    await page.locator("article").filter({ hasText: A }).getByRole("button", { name: /^(Start investigation|Continue investigation|Recover investigation|View delivered report|Open investigation)$/ }).click();
  });
  await check("exact selection and pinned identity; no other order controls", async () => {
    await workbench().waitFor();
    assert.equal(await workbench().count(), 1);
    const text = await identity().innerText();
    for (const value of [A, property, email, parcel, "TEST"]) assert.ok(text.includes(value), value);
    assert.ok(!(await page.locator("main").innerText()).includes(LEGACY));
    assert.ok(!(await page.locator("main").innerText()).includes(B));
    await page.screenshot({ path: resolve(artifacts, "selected-desktop.png"), fullPage: true });
  });
  await check("refresh keeps exact selected order", async () => {
    await page.reload(); await workbench().waitFor();
    assert.equal(await workbench().getAttribute("data-order-id"), A);
  });
  for (const scenario of [
    { width: 1440, height: 1000, input: "mouse", scroll: 15 },
    { width: 484, height: 828, input: "mouse", scroll: 15 },
    { width: 390, height: 844, input: "touch", scroll: 40 },
    { width: 320, height: 740, input: "keyboard", scroll: 15 },
    { width: 390, height: 844, input: "touch", scroll: 1600 },
    { width: 1920, height: 975, input: "mouse", scroll: 975 },
    { width: 1440, height: 1000, input: "mouse", scroll: 1600 },
    { width: 320, height: 740, input: "keyboard", scroll: 1600 },
  ]) {
    await check(`refresh/scroll return and isolated reselection: ${scenario.width}px ${scenario.input} ${scenario.scroll}px`, async () => {
      const name = `navigation-${scenario.width}-${scenario.input}-${scenario.scroll}`;
      rows[0].status = rows[0].status_enum = "processing";
      rows[1].status = rows[1].status_enum = "processing";
      await page.setViewportSize({ width: scenario.width, height: scenario.height });
      await page.goto(`${baseUrl}/admin/fulfillment`);
      await page.locator("article").filter({ hasText: A }).getByRole("button", { name: /^(Start investigation|Continue investigation|Recover investigation|View delivered report|Open investigation)$/ }).click();
      await workbench().waitFor();
      await sourceEditor();
      await page.keyboard.press("Control+Home");
      await page.waitForFunction(() => scrollY === 0);
      await scrollPageBy(scenario.scroll);
      await page.waitForFunction((amount) => scrollY >= amount, scenario.scroll);
      await page.reload();
      await workbench().waitFor();
      assert.equal(await workbench().getAttribute("data-order-id"), A);
      const restoredScrollY = await page.evaluate(() => scrollY);
      await sourceEditor();
      // Also exercise a user scroll after refresh: hydration can reset native
      // restoration, which must not make a formerly safe control interceptable.
      await page.keyboard.press("Control+Home");
      await page.waitForFunction(() => scrollY === 0);
      await scrollPageBy(scenario.scroll);
      await page.waitForFunction((amount) => scrollY >= amount, scenario.scroll);
      if (scenario.scroll > 500) {
        const pinned = await identity().boundingBox();
        assert.ok(pinned && pinned.y >= 0 && pinned.y + pinned.height < scenario.height);
        await page.screenshot({ path: resolve(artifacts, `${name}-pinned.png`) });
      }
      await (await sourceEditor()).fill("UNSAVED A ONLY");
      await page.getByRole("combobox", { name: /^Recorded outcome/ }).selectOption("unavailable");
      await page.getByText("Stop this investigation (rare)", { exact: true }).click();
      await page.getByRole("textbox", { name: "Reason for stopping this exact investigation" }).fill("A-only failure");
      await page.getByText("Optional PDF delivery", { exact: true }).click();
      await page.getByLabel("Optional report PDF for this order").setInputFiles({ name: "A-only.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-fixture") });
      await page.getByRole("heading", { name: property, exact: true }).click();
      await page.keyboard.press("Control+Home");
      await page.waitForFunction(() => scrollY === 0);
      await scrollPageBy(scenario.scroll);
      await page.waitForFunction((amount) => scrollY >= amount, scenario.scroll);
      const back = page.getByRole("button", { name: "Back to investigation queue", exact: true });
      // Measure before focus/click: locator auto-scroll must not hide an off-screen Back.
      const atRequestedScroll = await back.boundingBox();
      assert.ok(atRequestedScroll && atRequestedScroll.y >= 0 &&
        atRequestedScroll.y + atRequestedScroll.height <= scenario.height,
      "Back must be fully visible at the actual requested scroll position");
      if (scenario.input === "keyboard") await keyboardReach(back);
      // Tab navigation may scroll form fields. Return to the same depth while
      // retaining keyboard focus, then exercise Enter without a locator click.
      const focusedScroll = await page.evaluate(() => scrollY);
      await scrollPageBy(scenario.scroll - focusedScroll);
      await page.waitForFunction((amount) => Math.abs(scrollY - amount) <= 1, scenario.scroll);
      const box = await back.boundingBox();
      assert.ok(box);
      const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const before = await back.evaluate((button, { x, y }) => {
        const target = document.elementFromPoint(x, y);
        const nav = document.querySelector('nav[aria-label="Founder Operations"]');
        return { hash: location.hash, scrollY, target: target?.outerHTML, receivesPointer: button.contains(target), navBounds: nav?.getBoundingClientRect().toJSON(), backBounds: button.getBoundingClientRect().toJSON() };
      }, point);
      navigationChecks.push({ scenario, restoredScrollY, before });
      await page.screenshot({ path: resolve(artifacts, `${name}-before.png`) });
      assert.ok(before.receivesPointer, "Back button must receive the real pointer, not the operations bar");
      assert.ok(before.navBounds.bottom <= before.backBounds.top, "Operations navigation must not overlap Back");
      assert.ok(before.backBounds.top >= 0 && before.backBounds.bottom <= scenario.height);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (scenario.input === "touch") await page.touchscreen.tap(point.x, point.y);
      else if (scenario.input === "keyboard") await page.keyboard.press("Enter");
      else await page.mouse.click(point.x, point.y);
      await page.getByRole("heading", { name: "Investigator Dashboard", exact: true }).waitFor({ timeout: 5000 });
      assert.equal(new URL(page.url()).hash, "");
      assert.equal(await workbench().count(), 0);
      assert.equal(await identity().count(), 0);
      assert.equal(await page.locator("main input, main textarea, main select").count(), 0);
      await page.screenshot({ path: resolve(artifacts, `${name}-queue.png`) });
      await page.locator("article").filter({ hasText: B }).getByRole("button", { name: /^(Start investigation|Continue investigation|Recover investigation|View delivered report|Open investigation)$/ }).click();
      await workbench().waitFor();
      assert.equal(await workbench().getAttribute("data-order-id"), B);
      assert.equal(await (await sourceEditor()).inputValue(), "Persisted report B");
      assert.equal(await page.getByRole("combobox", { name: /^Recorded outcome/ }).inputValue(), "reviewed");
      await page.getByText("Stop this investigation (rare)", { exact: true }).click();
      assert.equal(await page.getByRole("textbox", { name: "Reason for stopping this exact investigation" }).inputValue(), "");
      await page.getByText("Optional PDF delivery", { exact: true }).click();
      assert.equal(await page.getByLabel("Optional report PDF for this order").inputValue(), "");
      assert.deepEqual(await workbench().getByRole("status").allTextContents(), ["Delivery blocked: Complete the investigation and approve one reviewed report version first. AI is not required."]);
      assert.equal(requests.length, 0, "Navigation must not submit order or notification requests");
    });
  }
  await check("shared operations navigation remains usable on Users and Entitlements", async () => {
    await page.keyboard.press("Control+Home");
    await page.waitForFunction(() => scrollY === 0);
    const operations = page.getByRole("navigation", { name: "Founder Operations", exact: true });
    await operations.getByRole("link", { name: "Users & Investigators", exact: true }).click();
    await page.getByRole("heading", { name: "Users & Investigators", exact: true, level: 1 }).waitFor();
    await keyboardReach(operations.getByRole("link", { name: "Entitlements", exact: true }));
    await page.keyboard.press("Enter");
    await page.getByRole("heading", { name: "Entitlements", exact: true }).waitFor();
    const nav = await operations.boundingBox();
    const heading = await page.getByRole("heading", { name: "Entitlements", exact: true }).boundingBox();
    assert.ok(nav && heading && nav.y + nav.height <= heading.y);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: resolve(artifacts, "operations-entitlements-mobile.png") });
    assert.equal(requests.length, 0);
  });
  await check("delayed nonselected details are discarded and failures are non-actionable", async () => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(`${baseUrl}/admin/fulfillment`);
    await page.locator("article").filter({ hasText: A }).waitFor();
    let start;
    let release;
    let finish;
    const started = new Promise((resolve) => { start = resolve; });
    const finished = new Promise((resolve) => { finish = resolve; });
    delayedDetail = { id: A, started: start, finished: finish, gate: new Promise((resolve) => { release = resolve; }) };
    await page.locator("article").filter({ hasText: A }).getByRole("button", { name: /^(Start investigation|Continue investigation|Recover investigation|View delivered report|Open investigation)$/ }).click();
    await started;
    // Address-bar hash navigation exercises an in-flight selection change. This
    // is not substituted for the mouse/touch/keyboard Back tests above.
    await page.evaluate((id) => { location.hash = `order-${id}`; }, B);
    await workbench().waitFor();
    assert.equal(await workbench().getAttribute("data-order-id"), B);
    assert.equal(await (await sourceEditor()).inputValue(), "Persisted report B");
    release();
    await finished;
    delayedDetail = null;
    assert.equal(await workbench().getAttribute("data-order-id"), B);
    assert.equal(await (await sourceEditor()).inputValue(), "Persisted report B");
    await page.getByRole("button", { name: "Back to investigation queue", exact: true }).click();
    await page.getByRole("heading", { name: "Investigator Dashboard", exact: true }).waitFor();
    assert.equal(await workbench().count(), 0);
    detailFailure = A;
    await page.locator("article").filter({ hasText: A }).getByRole("button", { name: /^(Start investigation|Continue investigation|Recover investigation|View delivered report|Open investigation)$/ }).click();
    await page.getByRole("heading", { name: "Could not load this investigation", exact: true }).waitFor();
    await page.getByRole("button", { name: "Retry this investigation", exact: true }).waitFor();
    assert.equal(await workbench().count(), 0);
    assert.equal(await page.locator("main input, main textarea, main select").count(), 0);
    await page.getByRole("button", { name: "Return to queue", exact: true }).click();
    await page.getByRole("heading", { name: "Investigator Dashboard", exact: true }).waitFor();
    detailFailure = null;
    assert.equal(requests.length, 0, "Detail navigation and read failures must submit zero mutations");
    await page.screenshot({ path: resolve(artifacts, "queue-after-private-read-regression.png") });
  });
  await check("account change clears loaded detail before another account can receive it", async () => {
    await open(A);
    let release;
    let start;
    let finish;
    const started = new Promise((resolve) => { start = resolve; });
    const finished = new Promise((resolve) => { finish = resolve; });
    delayedDetail = { id: A, started: start, finished: finish, gate: new Promise((resolve) => { release = resolve; }) };
    const nextUser = { ...user, id: "66666666-6666-4666-8666-666666666666" };
    await broadcastAuth({ ...session, user: nextUser, access_token: `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: nextUser.id, exp: 4102444800, role: "authenticated", aud: "authenticated" })}.fixture-only` });
    await started;
    assert.equal(await workbench().count(), 0, "Old account detail must clear while the new account request is pending");
    assert.ok(!(await page.locator("main").innerText()).includes("Persisted report A"));
    release();
    await finished;
    delayedDetail = null;
    await workbench().waitFor();
    assert.equal(await (await sourceEditor()).inputValue(), "OTHER ACCOUNT ONLY");
    assert.equal(requests.length, 0);
    activeUser = user;
    await page.reload();
    await workbench().waitFor();
    assert.equal(await (await sourceEditor()).inputValue(), "Persisted report A");
  });
  await check("exit and sign-out discard pending private details", async () => {
    for (const exit of ["queue", "sign-out"]) {
      activeUser = user;
      await page.goto(`${baseUrl}/admin/fulfillment`);
      await page.locator("article").filter({ hasText: A }).waitFor();
      let release;
      let start;
      let finish;
      const started = new Promise((resolve) => { start = resolve; });
      const finished = new Promise((resolve) => { finish = resolve; });
      delayedDetail = { id: A, started: start, finished: finish, gate: new Promise((resolve) => { release = resolve; }) };
      await page.locator("article").filter({ hasText: A }).getByRole("button", { name: /^(Start investigation|Continue investigation|Recover investigation|View delivered report|Open investigation)$/ }).click();
      await started;
      const count = detailReads.length;
      if (exit === "queue") {
        await page.evaluate(() => { location.hash = ""; });
        await page.getByRole("heading", { name: "Investigator Dashboard", exact: true }).waitFor();
      } else {
        await broadcastAuth(null);
        await page.waitForURL(/\/auth/);
      }
      release();
      await finished;
      delayedDetail = null;
      assert.equal(await workbench().count(), 0);
      assert.equal(detailReads.length, count);
      assert.ok(!(await page.locator("body").innerText()).includes("Persisted report A"));
      assert.equal(requests.length, 0);
    }
    activeUser = user;
  });
  await check("metadata request failure never falls back to private bulk reads", async () => {
    const count = detailReads.length;
    queueFailure = true;
    await page.goto(`${baseUrl}/admin/fulfillment`);
    await page.getByText("Could not load the Done-for-You investigation queue.", { exact: true }).waitFor();
    assert.equal(detailReads.length, count);
    assert.equal(await workbench().count(), 0);
    assert.equal(await page.locator("article").count(), 0);
    assert.equal(requests.length, 0);
    queueFailure = false;
    await page.getByRole("button", { name: "Retry queue", exact: true }).click();
    await page.locator("article").filter({ hasText: A }).waitFor();
    assert.equal(detailReads.length, count, "Queue retry must not read a private report");
    assert.equal(requests.length, 0);
  });
  await verifyPaymentDesk();
  await Promise.all(responseSettlements);
  assert.ok(networkResponses.some((entry) => !entry.id && entry.status === 200));
  assert.ok(networkResponses.some((entry) => entry.id === A && entry.status === 200));
  assert.ok(networkResponses.some((entry) => entry.id === B && entry.status === 200));
  assert.ok(!detailReads.some((entry) => entry.id === LEGACY));
  assert.deepEqual(failures, []);
  rows[0].status = rows[0].status_enum = "ready";
  rows[1].status = rows[1].status_enum = "ready";
  await page.setViewportSize({ width: 1440, height: 1000 });
  await open(A);
  await check("accessible exact-order reopen modal and status change preserve selection", async () => {
    await reopen(A);
    assert.equal(await workbench().getAttribute("data-order-id"), A);
    assert.equal(requests.at(-1).orderId, A);
    assert.equal(requests.at(-1).action, "reopen_review");
  });
  await check("report, checklist, failure, file and modal state cannot leak between orders", async () => {
    await (await sourceEditor()).fill("UNSAVED A ONLY");
    await page.getByRole("combobox", { name: /^Recorded outcome/ }).selectOption("unavailable");
    await page.getByText("Stop this investigation (rare)", { exact: true }).click();
    await page.getByRole("textbox", { name: "Reason for stopping this exact investigation" }).fill("A-only failure");
    await page.getByText("Optional PDF delivery", { exact: true }).click();
    await page.getByLabel("Optional report PDF for this order").setInputFiles({ name: "A-only.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-fixture") });
    // A hash change exercises reconciliation without remounting the whole page.
    // B is still ready in persisted fixture state; selection must fetch it now.
    await page.getByRole("button", { name: /Back to investigation queue/ }).click();
    await page.locator("article").filter({ hasText: B }).getByRole("button", { name: /^(Start investigation|Continue investigation|Recover investigation|View delivered report|Open investigation)$/ }).click();
    // A fresh exact-order read finds B ready; reopening must preserve B.
    await reopen(B);
    assert.equal(await (await sourceEditor()).inputValue(), "Persisted report B");
    assert.equal(await page.getByRole("combobox", { name: /^Recorded outcome/ }).inputValue(), "reviewed");
    await page.getByText("Stop this investigation (rare)", { exact: true }).click();
    assert.equal(await page.getByRole("textbox", { name: "Reason for stopping this exact investigation" }).inputValue(), "");
    await page.getByText("Optional PDF delivery", { exact: true }).click();
    assert.equal(await page.getByLabel("Optional report PDF for this order").inputValue(), "");
    await page.evaluate((id) => { location.hash = `order-${id}`; }, A);
    await page.waitForFunction((id) => document.querySelector('[data-order-id]')?.getAttribute("data-order-id") === id, A);
    assert.equal(await (await sourceEditor()).inputValue(), "Persisted report A");
      assert.equal(await page.getByRole("combobox", { name: /^Recorded outcome/ }).inputValue(), "reviewed");
  });
  await check("mobile pinned identity and primary action fit without horizontal overflow", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Mark this exact report ready" }).scrollIntoViewIfNeeded();
    const box = await identity().boundingBox();
    assert.ok(box && box.y >= 0 && box.y + box.height < 600);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: resolve(artifacts, "selected-mobile.png"), fullPage: true });
    await page.screenshot({ path: resolve(artifacts, "selected-mobile-viewport.png") });
  });
  await check("mark-ready outcomes distinguish acceptance, failure, disabled and already-sent", async () => {
    if (rows[0].status === "ready") await reopen(A);
    assert.ok(await page.getByRole("button", { name: "Mark this exact report ready", exact: true }).isDisabled());
    // Explicit fixture attestation of a separately approved combined version.
    // Actual database approval/delivery enforcement is covered by the isolated suite.
    rows[0].review_content.combinedReviewVersionId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    await page.reload(); await workbench().waitFor();
    for (const [response, expected] of [
      [{ ok: true, emailAccepted: true }, "customer email accepted"],
      [{ ok: false, code: "EMAIL_SEND_FAILED" }, "customer email failed"],
      [{ ok: false, code: "EMAIL_NOT_CONFIGURED" }, "service is disabled"],
      [{ ok: true, alreadySent: true, receipt: { status: "sent" } }, "email already recorded"],
    ]) {
      notification = response;
      if (rows[0].status === "ready") await reopen(A);
      await page.getByRole("button", { name: "Mark this exact report ready", exact: true }).click();
      await workbench().getByRole("status").filter({ hasText: expected }).waitFor();
      assert.equal(await workbench().getAttribute("data-order-id"), A);
      assert.equal(requests.at(-1).orderId, A);
    }
    await page.screenshot({ path: resolve(artifacts, "delivery-result.png"), fullPage: true });
  });
  await check("legacy is deliberate; unknown/partial selection exposes no other workbench", async () => {
    await open(LEGACY);
    assert.ok((await workbench().innerText()).includes("legacy-format order"));
    await page.goto(`${baseUrl}/admin/fulfillment#order-22222222-2222-4222-8222-222222222222`);
    await page.getByRole("heading", { name: "No accessible investigation found", exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Retry this investigation", exact: true }).count(), 0);
    assert.equal(await workbench().count(), 0);
    const readsBeforeInvalid = { details: detailReads.length, summaries: summaryReads.length };
    await page.goto(`${baseUrl}/admin/fulfillment#order-384be2fe`);
    await page.getByRole("alert").filter({ hasText: "This investigation link is invalid. No orders were loaded." }).waitFor();
    await page.getByRole("button", { name: "Back to queue", exact: true }).waitFor();
    assert.equal(detailReads.length, readsBeforeInvalid.details);
    assert.equal(summaryReads.length, readsBeforeInvalid.summaries);
    assert.equal(await workbench().count(), 0);
  });
  await check("incomplete saved content blocks both delivery controls", async () => {
    rows[1].status = rows[1].status_enum = "processing";
    rows[1].review_content.bottomLine = "";
    await open(B);
    // The fixture changed persisted content out of band; reload like the operator
    // would, rather than expecting a hash-only navigation to refetch the queue.
    await page.reload();
    await workbench().waitFor();
    assert.ok(await page.getByRole("button", { name: "Mark this exact report ready" }).isDisabled());
    await page.getByText("Optional PDF delivery", { exact: true }).click();
    assert.ok(await page.getByRole("button", { name: "Upload PDF and deliver this exact report" }).isDisabled());
    assert.ok((await workbench().innerText()).includes("Delivery blocked:"));
    await page.getByRole("button", { name: /Back to investigation queue/ }).click();
    assert.equal(await workbench().count(), 0);
    assert.equal(await page.locator("main input, main textarea, main select").count(), 0);
  });
  await check("failed investigation has a deliberate recovery confirmation and retains its report", async () => {
    rows[0].status = rows[0].status_enum = "failed";
    rows[0].failure_reason = "Synthetic stop";
    const saved = structuredClone(rows[0].review_content);
    const before = requests.length;
    await page.goto(`${baseUrl}/admin/fulfillment`);
    const card = page.locator("article").filter({ hasText: A });
    await card.getByText("Needs recovery", { exact: true }).waitFor();
    await card.getByRole("button", { name: "Recover investigation", exact: true }).click();
    assert.equal(requests.length, before, "Opening recovery must remain read-only");
    await page.getByRole("button", { name: "Reopen and continue investigation", exact: true }).click();
    const dialog = page.getByRole("alertdialog");
    await dialog.waitFor();
    assert.ok((await dialog.innerText()).includes(A));
    assert.ok((await dialog.innerText()).includes("Nothing is delivered or emailed"));
    await page.screenshot({ path: resolve(artifacts, "recovery-confirmation.png") });
    await dialog.getByRole("button", { name: "Keep stopped", exact: true }).click();
    assert.equal(requests.length, before);
    await page.getByRole("button", { name: "Reopen and continue investigation", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Reopen investigation", exact: true }).click();
    await page.getByRole("button", { name: "Mark this exact report ready", exact: true }).waitFor();
    assert.equal(requests.length, before + 1);
    assert.deepEqual(rows[0].review_content, saved);
    assert.equal(requests.at(-1).action, "reopen_review");
  });
  await check("Founder Ops onboards investigators without silently escalating customers", async () => {
    const usersPage = await context.newPage();
    usersPage.on("pageerror", (error) => failures.push(error.message));
    await usersPage.goto(`${baseUrl}/admin/users`);
    await usersPage.getByRole("heading", { name: "Users & Investigators", exact: true, level: 1 }).waitFor();
    await usersPage.getByRole("button", { name: "Refresh investigators" }).and(usersPage.locator(":enabled")).waitFor();
    assert(!(await usersPage.locator("body").innerText()).includes("Sign in is required"));
    investigatorDirectoryFailure = true;
    await usersPage.getByRole("button", { name: "Refresh investigators" }).click();
    await usersPage.getByText("Synthetic directory unavailable", { exact: true }).waitFor();
    investigatorDirectoryFailure = false;
    await usersPage.getByRole("button", { name: "Refresh investigators" }).click();
    await usersPage.getByText("Synthetic directory unavailable", { exact: true }).waitFor({ state: "hidden" });
    await usersPage.getByRole("button", { name: "Add investigator", exact: true }).click();
    await usersPage.getByLabel("Name", { exact: true }).fill("New Investigator");
    await usersPage.getByLabel("Email", { exact: true }).fill("new-investigator@example.invalid");
    await usersPage.screenshot({ path: resolve(artifacts, "investigator-onboarding-desktop.png"), fullPage: true });
    await usersPage.setViewportSize({ width: 390, height: 844 });
    assert.ok(await usersPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await usersPage.screenshot({ path: resolve(artifacts, "investigator-onboarding-mobile.png"), fullPage: true });
    await usersPage.getByRole("button", { name: "Send investigator invitation", exact: true }).click();
    await usersPage.getByRole("status").filter({ hasText: "They remain pending" }).waitFor();

    await usersPage.getByLabel("Name", { exact: true }).fill("Existing Customer");
    await usersPage.getByLabel("Email", { exact: true }).fill("existing@example.invalid");
    const beforeExisting = onboardingRequests.length;
    await usersPage.getByRole("button", { name: "Send investigator invitation", exact: true }).click();
    await usersPage.getByRole("alert").filter({ hasText: "ordinary customer account" }).waitFor();
    assert.equal(onboardingRequests.length, beforeExisting + 1);
    assert.equal(onboardingRequests.at(-1).action, "invite-investigator");
    await usersPage.getByRole("button", { name: "Grant investigator role to this existing customer", exact: true }).click();
    await usersPage.getByRole("status").filter({ hasText: "least-privilege investigator role" }).waitFor();
    assert.equal(onboardingRequests.at(-1).action, "grant-existing-investigator");
    assert.ok(!(await usersPage.locator("body").innerText()).includes("service_role"));
    await usersPage.close();
  });
  await check("existing investigator is found by name and assigned only to this customer order", async () => {
    const panel = page.locator("[data-investigator-access]");
    await panel.getByRole("textbox", { name: "Search investigator by name or email" }).fill("Synthetic Investigator");
    await panel.getByRole("button", { name: "Find user", exact: true }).click();
    await panel.getByRole("button", { name: /Synthetic Investigator.*investigator@example.invalid/ }).waitFor();
    assert.ok(!(await panel.innerText()).includes("Customer account"));
    assert.ok(!(await panel.innerText()).includes(WORKER));
    await panel.getByRole("button", { name: "Assign to this investigation", exact: true }).click();
    await panel.getByRole("status").filter({ hasText: "can now work on this customer investigation" }).waitFor();
    assert.equal(assignmentRequests.length, 1);
    await panel.screenshot({ path: resolve(artifacts, "investigator-assignment.png") });
  });
  await check("empty Property Checks can continue without uploads or invented evidence", async () => {
    const before = requests.length;
    const workBefore = structuredClone(investigationSnapshot(A).userData.investigationWork);
    await page.getByRole("navigation", { name: "Customer investigation steps" }).getByRole("button", { name: /Property Checks/i }).click();
    const step = page.locator("[data-property-checks-optional]");
    await step.getByText("No optional files added", { exact: true }).waitFor();
    await step.screenshot({ path: resolve(artifacts, "optional-property-checks.png") });
    allowChecksAcknowledgement = true;
    try {
      await step.getByRole("button", { name: "Continue without additional documents", exact: true }).click();
      await page.getByRole("button", { name: "Continue to Strategy", exact: true }).waitFor();
    } finally { allowChecksAcknowledgement = false; }
    assert.equal(checksPatches.length, 1, "Exactly one acknowledged workflow save");
    assert.deepEqual(investigationSnapshot(A).userData.investigationWork, workBefore);
    assert.deepEqual(investigationSnapshot(A).assets, []);
    assert.ok(acknowledgedReads > 0, "Continue waits for persisted acknowledgement read-back");
    assert.equal(requests.length, before, "Continuing without files must not invent evidence or call a provider");
  });
  await check("report uses satellite-style map with recorded boundary on desktop and narrow screens", async () => {
    await page.getByRole("navigation", { name: "Customer investigation steps" }).getByRole("button", { name: /Report/i }).click();
    const hero = page.locator("[data-report-satellite-map]");
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 950 });
      await hero.locator("canvas").waitFor();
      await hero.scrollIntoViewIfNeeded();
      await page.waitForFunction(() => document.querySelector("[data-report-satellite-map] canvas")?.width > 0);
      assert.ok(mapRequests.some((path) => path.includes("satellite-streets-v12")));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await hero.screenshot({ path: resolve(artifacts, `report-map-${width}.png`) });
      await page.locator("#report-opening-header").evaluate((header) => {
        const pinned = document.querySelector('header[aria-label="Selected order identity"]');
        header.style.scrollMarginTop = `${(pinned?.getBoundingClientRect().height ?? 0) + 24}px`;
        header.scrollIntoView({ block: "start" });
      });
      await page.screenshot({ path: resolve(artifacts, `report-decision-brief-app-${width}.png`) });
      const beforeReading = requests.length;
      await page.getByRole("link", { name: "Explore the supporting evidence", exact: true }).click();
      await page.locator("#report-evidence").waitFor({ state: "visible" });
      assert.ok(await page.locator("#report-evidence").evaluate((evidence) =>
        evidence.getBoundingClientRect().top >= document.querySelector('header[aria-label="Selected order identity"]').getBoundingClientRect().bottom),
      "Report destinations must remain below the pinned order header");
      assert.equal(requests.length, beforeReading, "Reading report evidence must not save, approve or call a provider");
    }
    assert.ok((await hero.innerText()).includes("recorded parcel boundary"));
  });
  await Promise.all(responseSettlements);
  await check("invite acceptance saves password without changing roles; expired/admin sessions rejected", async () => {
    for (const mode of ["invited", "expired", "admin"]) {
      const inviteContext = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
      const inviteUser = { ...user, id: WORKER, email: "invite@example.invalid", invited_at: "2026-09-13T00:00:00Z" };
      await inviteContext.addInitScript(({ session }) => {
        for (const key of ["sb-127-auth-token", "sb-fixture-auth-token", "sb-easyerf-auth-token", "sb-xiqpfhsdlvwrwhclonsg-auth-token"])
          localStorage.setItem(key, JSON.stringify(session));
      }, { session: { ...session, user: inviteUser } });
      let passwordWrites = 0;
      await inviteContext.route("**/*", (route) => {
        const request = route.request(), url = new URL(request.url());
        if (url.pathname === "/auth/v1/user") {
          if (mode === "expired") return route.fulfill({ status: 401, json: { message: "Session expired" } });
          if (request.method() === "PUT") {
            assert.deepEqual(request.postDataJSON(), {
              password: "Synthetic-invite-password", code_challenge: null, code_challenge_method: null,
            });
            passwordWrites++;
          } else assert.equal(request.method(), "GET");
          return route.fulfill({ json: inviteUser });
        }
        if (url.pathname === "/rest/v1/user_roles") {
          assert.equal(request.method(), "GET");
          return route.fulfill({ json: [{ role: mode === "admin" ? "admin" : "moderator" }] });
        }
        if (url.origin === new URL(baseUrl).origin && !url.pathname.startsWith("/api/")) return route.continue();
        return route.abort("blockedbyclient");
      });
      const invitePage = await inviteContext.newPage();
      await invitePage.goto(`${baseUrl}/invite/accept`);
      if (mode === "invited") {
        await invitePage.getByLabel("New password", { exact: true }).fill("Synthetic-invite-password");
        await invitePage.getByLabel("Confirm password", { exact: true }).fill("Synthetic-invite-password");
        await invitePage.screenshot({ path: resolve(artifacts, "invite-acceptance-mobile.png"), fullPage: true });
        await invitePage.getByRole("button", { name: "Set password and activate account" }).click();
        await invitePage.getByRole("status").filter({ hasText: "Your password is saved" }).waitFor();
        assert.equal(passwordWrites, 1);
      } else {
        await invitePage.getByRole("alert").waitFor();
        assert.equal(await invitePage.getByLabel("New password", { exact: true }).count(), 0);
        assert.equal(passwordWrites, 0);
      }
      await inviteContext.close();
    }
  });
  }
  assert.deepEqual(failures, []);
  console.log(`VERIFIED built-browser fixture acceptance: ${checks.length} groups; candidate ${sha}; dirty=${Boolean(dirty)}; external backend requests: 0`);
} catch (error) {
  failures.push(error.stack || String(error));
  await page.screenshot({ path: resolve(artifacts, "failure.png"), fullPage: true });
  throw error;
} finally {
  await context.tracing.stop({ path: resolve(artifacts, "trace.zip") });
  await writeFile(resolve(artifacts, "receipt.json"), JSON.stringify({ sha, dirty: Boolean(dirty), checks, navigationChecks, summaryReads, detailReads, networkResponses, assignmentRequests, onboardingRequests, mapRequests, failures, mockedRequests: requests, productionAccess: false, imagery: "Synthetic isolated style; not provider uptime or cadastral proof" }, null, 2));
  await browser.close();
}
