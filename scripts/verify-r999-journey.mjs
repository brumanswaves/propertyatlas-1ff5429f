// Optional integration proof. An in-memory PostgreSQL database only. No connection string.
// Run with EASY_ERF_PGLITE_MODULE pointing to a local @electric-sql/pglite/dist/index.js.
import "./verify-mobile-network.mjs";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createServer } from "vite";
import assert from "node:assert/strict";

const customer = "22222222-2222-4222-8222-222222222222";
const other = "66666666-6666-4666-8666-666666666666";
const founder = "11111111-1111-4111-8111-111111111111";
const parcel = "csg:lpi:c00000010000004200000";
const sql = (file) =>
  readFileSync(file, "utf8")
    .replaceAll("\r", "")
    .replace(/^\\set ON_ERROR_STOP on$/gm, "")
    .replace(/^\\i (\S+)\s*$/gm, (_, include) => sql(include) + "\n")
    // Fixture uses core gen_random_uuid(). No other pgcrypto functions are required.
    .replace("create extension if not exists pgcrypto;", "");

export async function runJourney({ load, reset, admin, checkout, webhook, brief }) {
  const { PGlite } = await import(pathToFileURL(resolve(process.env.EASY_ERF_PGLITE_MODULE)));
  const db = new PGlite();
  const checks = [];
  const pass = (title) => {
    checks.push(title);
    console.log("PASS", title);
  };
  const vite = await createServer({
    configFile: false,
    envFile: false,
    appType: "custom",
    server: { middlewareMode: true, hmr: false, watch: null },
    resolve: { alias: { "@": resolve("src") } },
    optimizeDeps: { noDiscovery: true },
  });
  const query = async (statement, args = []) => (await db.query(statement, args)).rows;
  const one = async (...args) => (await query(...args))[0];
  const actor = async (id) => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id || ""]);
    if (id) await db.exec("set role authenticated");
  };
  try {
    const schema = sql("scripts/verify-shared-investigation.sql");
    for (const batch of schema.split(/(?=^begin;$)|(?<=^rollback;$)/gm)) {
      if (batch.trim()) await db.exec(batch);
    }
    await db.exec(
      sql("supabase/migrations/20260911180000_recover_failed_easy_erf_investigation.sql"),
    );
    await db.exec(
      "create role authenticator; alter table auth.users add column if not exists banned_until timestamptz;",
    );
    await db.exec(sql("supabase/migrations/20260913161422_founder_account_access.sql"));
    await db.exec(
      sql("supabase/migrations/20261222073800_protect_unfinished_investigation_reports.sql"),
    );
    const { createEmptyErfWorkspaceState } = await vite.ssrLoadModule(
      "/src/lib/workbench/erfWorkspaceState.ts",
    );
    const { buildSavedInvestigationUserDataPatch } = await vite.ssrLoadModule(
      "/src/lib/workbench/savedInvestigationProjection.ts",
    );
    const { handleInvestigationReviewRequest } = await vite.ssrLoadModule(
      "/src/lib/investigation/investigationReviewServer.ts",
    );
    const { investigationReviewVersionSchema } = await vite.ssrLoadModule(
      "/src/lib/investigation/investigationReviewVersion.ts",
    );
    const { matchesCheckout } = await vite.ssrLoadModule("/src/lib/humanReview/checkoutReturn.ts");
    const workspace = createEmptyErfWorkspaceState();
    workspace.identityStatus = "looks_correct";
    workspace.marketAddressSaved = true;
    const normalizedParcel = {
      id: parcel,
      source: "csg",
      sourceLabel: "Synthetic map fixture",
      erfNumber: 42,
      portion: 0,
      lpi: parcel.split(":")[2].toUpperCase(),
      knownFields: [],
      missingFields: [],
      municipality: "Test municipality",
    };
    const saved = { normalizedParcel, ...buildSavedInvestigationUserDataPatch(parcel, workspace) };
    await actor(customer);
    await query(
      "insert into public.saved_properties(user_id,parcel_id,user_data) values ($1,$2,$3)",
      [customer, parcel, saved],
    );
    // SDK transport is replaced, but the rows, grants, transitions and triggers are PostgreSQL.
    const rpc = async (name, args) => {
      assert.ok(
        [
          "record_easy_erf_stripe_payment",
          "attach_easy_erf_human_review_request",
          "read_order_investigation",
          "record_investigation_brief",
          "approve_investigation_review",
        ].includes(name),
      );
      const params = Object.keys(args).map((key, i) => {
        assert.match(key, /^p_[a-z_]+$/);
        return key + " => $" + (i + 1);
      });
      const values = Object.values(args).map((v) =>
        v !== null && typeof v === "object" ? JSON.stringify(v) : v,
      );
      const row = await one(
        "select public." + name + "(" + params.join(",") + ") as result",
        values,
      );
      return { data: row.result, error: null };
    };
    const asService = async () => {
      await actor(null);
      await db.exec("set role service_role");
    };
    reset();
    admin.auth.getUser = async () => ({
      data: { user: { id: customer, email: "customer@example.com" } },
      error: null,
    });
    admin.from = (table) => {
      assert.ok(["saved_properties", "human_review_requests"].includes(table));
      const filter = {};
      let insert;
      return {
        select() {
          return this;
        },
        eq(k, v) {
          filter[k] = v;
          return this;
        },
        insert(row) {
          insert = row;
          return this;
        },
        async single() {
          await asService();
          assert.equal(insert.user_id, customer);
          const row = await one(
            "insert into public.human_review_requests (user_id,parcel_id,property_reference_hint,focus,scope_acknowledged_at,status) values ($1,$2,$3,$4,$5,$6) returning id",
            [
              insert.user_id,
              insert.parcel_id,
              insert.property_reference_hint,
              insert.focus,
              insert.scope_acknowledged_at,
              insert.status,
            ],
          );
          return { data: row, error: null };
        },
        async maybeSingle() {
          if (table === "saved_properties") {
            await actor(customer);
            const row = await one(
              "select user_id,parcel_id,user_data->'normalizedParcel'->>'id' as identity,user_data->'normalizedParcel'->>'lpi' as lpi,user_data->'normalizedParcel'->>'source' as source,user_data->'normalizedParcel'->>'erfNumber' as erf,user_data->'normalizedParcel'->>'portion' as portion from public.saved_properties where user_id=$1 and parcel_id=$2",
              [filter.user_id, filter.parcel_id],
            );
            return { data: row, error: null };
          }
          await asService();
          return {
            data: await one(
              "select id,user_id,parcel_id,property_reference_hint from public.human_review_requests where id=$1",
              [filter.id],
            ),
            error: null,
          };
        },
      };
    };
    admin.rpc = async (name, args) => {
      await asService();
      return rpc(name, args);
    };
    load("supabase/functions/easy-erf-r999-checkout/index.ts");
    const handoff = await checkout({
      ...brief,
      parcelId: parcel,
      propertyReferenceHint: "Wrong address from a link",
    });
    assert.equal(handoff.status, 200);
    const request = handoff.body.reviewRequestId;
    assert.equal(new URL(handoff.body.url).searchParams.get("client_reference_id"), request);
    load("supabase/functions/easy-erf-stripe-webhook/index.ts");
    const event = { client_reference_id: request, id: "cs_test_isolated_journey" };
    const first = await webhook(event);
    assert.equal(first.status, 200);
    const order = first.body.orderId;
    assert.equal((await webhook(event)).body.orderId, order);
    await actor(customer);
    const getOrder = () =>
      query(
        "select id, user_id, parcel_id, review_request_id, status_enum, status, report_type, price_cents, payload, review_content, review_focus, review_context, intended_use, created_at, completed_at, provider from public.report_orders where provider_order_ref=$1",
        [event.id],
      );
    const statusRows = async () =>
      (await query("select public.list_my_investigation_status() as item")).map((row) => row.item);
    const summaries = async () => {
      const list = await statusRows();
      assert.ok(list.every((row) => row.user_id === customer));
      assert.doesNotMatch(
        JSON.stringify(list),
        /review_content|review_context|pdf_storage_path|customerNotification|customerEmail|stripeEventId|stripeCheckoutSessionId|Synthetic reviewer/,
      );
      return list.filter((row) => row.id === order);
    };
    const paidSummary = (await summaries())[0];
    const paid = await getOrder();
    assert.equal(paid.length, 1);
    assert.ok(
      matchesCheckout(
        { owner: customer, request, parcel, mode: "test", started: Date.now() },
        paidSummary,
      ),
    );
    assert.ok(
      matchesCheckout(
        { owner: customer, request, parcel, mode: "test", started: Date.now() },
        paid[0],
      ),
    );
    assert.ok(!paid[0].payload.propertyReference.includes("Wrong address"));
    pass(
      "One saved plot and checkout, repeated webhook, one paid record bound to its account, plot and brief",
    );
    await actor(other);
    assert.equal((await getOrder()).length, 0);
    assert.ok((await statusRows()).every((row) => row.user_id === other && row.id !== order));
    const transition = async (action) => {
      await asService();
      await query("select * from public.transition_easy_erf_report_order($1,$2,$3,null,null)", [
        order,
        action,
        founder,
      ]);
    };
    await transition("start_review");
    await assert.rejects(() => transition("mark_ready"), /structured|approval/i);
    const read = async () => {
      await actor(founder);
      return (await rpc("read_order_investigation", { p_order_id: order })).data;
    };
    const start = await read();
    const content = {
      bottomLine: "Synthetic reviewer summary for plot 42.",
      known: ["Synthetic map verified."],
      potential: ["Plans need verification."],
      risks: ["No site survey."],
      unknowns: ["Zoning is unresolved."],
      nextSteps: ["Ask for written zoning confirmation."],
    };
    const approve = (expectedRevision) =>
      handleInvestigationReviewRequest(
        new Request("http://127.0.0.1/api/investigations/review", {
          method: "POST",
          body: JSON.stringify({
            action: "human_approve",
            orderId: order,
            expectedRevision,
            customerId: customer,
            parcelId: parcel,
            content,
          }),
        }),
        {
          authenticate: async () => ({
            user: { id: founder },
            supabase: {
              rpc: async (name, args) => {
                await actor(founder);
                return rpc(name, args);
              },
            },
          }),
          serviceClient: () => ({ rpc: admin.rpc }),
          fetchImpl: () => assert.fail("Unexpected provider call"),
        },
      );
    assert.equal((await approve(start.revision)).status, 409);
    const investigationWork = Object.fromEntries(
      [
        "cadastral_evidence",
        "ownership_title",
        "zoning_planning",
        "property_checks",
        "market_evidence",
        "strategy_calculations",
        "site_potential",
      ].map((key) => [
        key,
        {
          source: "Synthetic test source",
          checkedAt: "2026-12-01T00:00:00.000Z",
          result: "Checked the fixture",
          reason: "No external source allowed",
          limitation: "Synthetic evidence only",
          disposition: key === "property_checks" ? "reviewed" : "unavailable",
        },
      ]),
    );
    await actor(founder);
    await query("select public.patch_order_investigation($1,$2,$3)", [
      order,
      start.revision,
      { investigationWork },
    ]);
    assert.equal((await approve(start.revision)).status, 409);
    const scope = await read();
    const response = await approve(scope.revision);
    const approval = await response.json();
    assert.equal(response.status, 200, JSON.stringify(approval));
    assert.equal(approval.delivered, false);
    const version = approval.versionId;
    const reopen = async (id, revision = version) => {
      await actor(id);
      return (
        await one("select public.read_investigation_review($1,$2) as result", [order, revision])
      ).result;
    };
    assert.equal(await reopen(customer), null);
    assert.deepEqual(
      await getOrder(),
      [],
      "An approved but undelivered review must not reach the buyer via the order",
    );
    const awaitingDelivery = (await summaries())[0];
    assert.equal(awaitingDelivery.status_enum, "fulfilling");
    await actor(founder);
    assert.equal((await getOrder())[0].review_content.bottomLine, content.bottomLine);
    assert.ok(
      (await query("select id from public.list_easy_erf_founder_queue()")).some(
        (row) => row.id === order,
      ),
    );
    assert.ok(!(await statusRows()).some((row) => row.id === order));
    await actor(null);
    await query("update auth.users set banned_until=now()+interval '10 minutes' where id=$1", [
      customer,
    ]);
    await actor(customer);
    assert.deepEqual(await statusRows(), []);
    await actor(null);
    await query("update auth.users set banned_until=null where id=$1", [customer]);
    await db.exec("set role anon");
    await assert.rejects(statusRows, (e) => e.code === "42501");
    pass(
      "Customer has status only before delivery. Staff review remains available. Other accounts, signed out and suspension protected",
    );
    pass(
      "Missing work and stale review blocked, human-only approval saved, pre-delivery access denied",
    );
    await transition("mark_ready");
    const delivered = investigationReviewVersionSchema.parse(await reopen(customer));
    assert.equal(delivered.id, version);
    assert.equal(delivered.customer_id, customer);
    assert.ok(delivered.delivered_at);
    assert.equal(delivered.edited_brief.bottomLine, content.bottomLine);
    assert.equal((await getOrder())[0].review_content.combinedReviewVersionId, version);
    await assert.rejects(() => transition("mark_ready"), /Only processing orders/);
    await assert.rejects(
      () => reopen(other),
      (e) => e.code === "42501",
    );
    assert.equal(await reopen(customer, other), null);
    await actor(null);
    await db.exec("set role anon");
    await assert.rejects(
      () => query("select public.read_investigation_review($1,$2)", [order, version]),
      (e) => e.code === "42501",
    );
    pass(
      "Single delivery, exact-version reopen, second account, wrong version and anonymous access denied",
    );
    await asService();
    // Exercise receipt storage only. No mail provider, recipient contact or send.
    const receipt = () =>
      query(
        "select * from public.record_easy_erf_customer_email_attempt($1,$2,'customer@example.com','sent','resend',(select completed_at from public.report_orders where id=$1),'fixture_no_email_sent',null)",
        [order, founder],
      );
    await receipt();
    const again = await reopen(customer);
    assert.equal(again.id, version);
    assert.equal((await getOrder())[0].review_content.customerNotification.status, "sent");
    pass("Simulated notification receipt recorded against delivered version and report reopened");
    const ready = (await getOrder())[0];
    const readySummary = (await summaries())[0];
    assert.equal(readySummary.status_enum, "complete");
    await transition("reopen_review");
    await actor(customer);
    assert.deepEqual(await getOrder(), []);
    assert.equal((await summaries())[0].status_enum, "fulfilling");
    assert.equal((await reopen(customer)).id, version);
    pass("Reopening staff work withholds the working copy and preserves the prior frozen delivery");
    const output = resolve(process.env.EASY_ERF_BROWSER_ARTIFACTS || "artifacts/r999-offline");
    mkdirSync(output, { recursive: true });
    writeFileSync(
      resolve(output, "synthetic-orders.json"),
      JSON.stringify({ paid: paidSummary, awaitingDelivery, readySummary, ready, version: again }),
    );
    writeFileSync(
      resolve(output, "journey.json"),
      JSON.stringify(
        {
          checks,
          matchedOrders: paid.length,
          providerCalls: 0,
          actualCharges: 0,
          emailsSent: 0,
          limitations:
            "In-memory PostgreSQL. Simulated Auth, SDK, Stripe signature and mail. No live evidence.",
        },
        null,
        2,
      ),
    );
  } finally {
    await db.close();
    await vite.close();
  }
}
