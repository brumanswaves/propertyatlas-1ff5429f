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
const parcel = process.env.EASY_ERF_SYNTHETIC_LPI || "csg:lpi:c00000010000004200000";
assert.match(parcel, /^csg:lpi:[a-z]\d{15}00000$/);
const erf = Number(parcel.slice(-13, -5));
assert.ok(erf > 0);
const sql = (file) =>
  readFileSync(file, "utf8")
    .replaceAll("\r", "")
    .replace(/^\\set ON_ERROR_STOP on$/gm, "")
    .replace(/^\\i (\S+)\s*$/gm, (_, include) => sql(include) + "\n")
    // Fixture uses core gen_random_uuid(). No other pgcrypto functions are required.
    .replace("create extension if not exists pgcrypto;", "");

export async function runJourney({
  load,
  reset,
  admin,
  checkout,
  webhook,
  brief,
  pilot,
  publicTest,
}) {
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
    await db.exec(sql("supabase/migrations/20261222185000_bind_easy_erf_hosted_checkout.sql"));
    await db.exec(sql("supabase/migrations/20261222220000_public_review_checkout.sql"));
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
      erfNumber: erf,
      portion: 0,
      lpi: parcel.split(":")[2].toUpperCase(),
      knownFields: [],
      missingFields: [],
      municipality: "Test municipality",
    };
    const saved = {
      ...(pilot
        ? { normalizedParcelId: parcel, privateMemo: "synthetic bookmark note", manualAsk: "12345" }
        : { normalizedParcel }),
      ...buildSavedInvestigationUserDataPatch(parcel, workspace),
    };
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
          "record_easy_erf_hosted_payment",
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
    const pilotRequest = "88888888-8888-4888-8888-888888888888";
    const pilotEvent = pilot?.(customer, parcel, pilotRequest);
    admin.auth.getUser = async () => ({
      data: {
        user: { id: customer, email: "customer@example.com", email_confirmed_at: "synthetic" },
      },
      error: null,
    });
    admin.from = (table) => {
      assert.ok(["saved_properties", "human_review_requests"].includes(table));
      const filter = {};
      let insert, binding;
      return {
        select() {
          return this;
        },
        eq(k, v) {
          filter[k] = v;
          return this;
        },
        ilike(k, v) {
          assert.equal(k, "parcel_id");
          filter[k] = v;
          return this;
        },
        not(k, op, v) {
          assert.deepEqual([k, op, v], ["public_checkout_link_id", "is", null]);
          return this;
        },
        in(k, v) {
          assert.deepEqual([k, ...v], ["status", "checkout_started", "paid"]);
          return this;
        },
        update(row) {
          binding = row;
          return this;
        },
        is(k, v) {
          assert.equal(k, "stripe_checkout_session_id");
          assert.equal(v, null);
          return this;
        },
        insert(row) {
          insert = row;
          return this;
        },
        async single() {
          await asService();
          if (binding?.status === "cancelled") {
            const data = await one(
              "update public.human_review_requests set status='cancelled' where id=$1 and user_id=$2 and status=$3 and stripe_checkout_session_id is not distinct from $4 returning id",
              [filter.id, filter.user_id, filter.status, filter.stripe_checkout_session_id ?? null],
            );
            return { data, error: null };
          }
          if (binding) {
            const row = await one(
              "update public.human_review_requests set stripe_checkout_session_id=$1,stripe_checkout_price_id=$2 where id=$3 and user_id=$4 and parcel_id=$5 and status=$6 and stripe_checkout_session_id is null returning id,stripe_checkout_session_id",
              [
                binding.stripe_checkout_session_id,
                binding.stripe_checkout_price_id,
                filter.id,
                filter.user_id,
                filter.parcel_id,
                filter.status,
              ],
            );
            return { data: row, error: null };
          }
          assert.equal(insert.user_id, customer);
          try {
            const row = await one(
              "insert into public.human_review_requests (user_id,parcel_id,property_reference_hint,focus,scope_acknowledged_at,status,id,public_checkout_link_id,context,intended_use) values ($1,$2,$3,$4,$5,$6,coalesce($7::uuid,gen_random_uuid()),$8,$9,$10) returning id",
              [
                insert.user_id,
                insert.parcel_id,
                insert.property_reference_hint,
                insert.focus,
                insert.scope_acknowledged_at,
                insert.status,
                insert.id ?? null,
                insert.public_checkout_link_id ?? null,
                insert.context,
                insert.intended_use,
              ],
            );
            return { data: row, error: null };
          } catch (error) {
            if (error.code === "23505") return { data: null, error };
            throw error;
          }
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
          if (filter.user_id)
            return {
              data: await one(
                "select * from public.human_review_requests where user_id=$1 and lower(parcel_id)=lower($2) and public_checkout_link_id is not null and status in ('checkout_started','paid')",
                [filter.user_id, filter.parcel_id],
              ),
              error: null,
            };
          return {
            data: await one(
              "select id,user_id,parcel_id,property_reference_hint,stripe_checkout_session_id,stripe_checkout_price_id,public_checkout_link_id from public.human_review_requests where id=$1",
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
    if (pilot) {
      const request = {
        action: publicTest ? "public_availability" : "pilot_availability",
        parcelId: parcel,
      };
      assert.equal((await checkout(request)).status, 409);
      assert.equal((await checkout({ ...brief, parcelId: parcel })).status, 409);
      const { saveMapPlot } = await vite.ssrLoadModule("/src/lib/workbench/saveMapPlot.ts");
      const { indexOfficialFeature } = await vite.ssrLoadModule(
        "/src/lib/search/officialParcelIndex.ts",
      );
      const selected = indexOfficialFeature("csg-parcels", {
        type: "Feature",
        properties: { ID: normalizedParcel.lpi, PARCEL_NO: String(erf), PORTION: "0" },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [0, 0],
              [0, 1],
              [1, 1],
              [1, 0],
              [0, 0],
            ],
          ],
        },
      });
      const bookmark = async () => {
        await actor(customer);
        return one(
          "select user_data from public.saved_properties where user_id=$1 and parcel_id=$2",
          [customer, parcel],
        );
      };
      let patches = 0;
      const mapClient = {
        auth: {
          getSession: async () => ({
            data: { session: { user: { id: customer }, access_token: "synthetic" } },
          }),
        },
        from(table) {
          assert.equal(table, "saved_properties");
          return {
            select(fields) {
              assert.ok(!fields.includes("*"));
              return this;
            },
            eq(k, v) {
              assert.equal(v, k === "user_id" ? customer : parcel);
              return this;
            },
            setHeader(_, v) {
              assert.equal(v, "Bearer synthetic");
              return this;
            },
            async abortSignal() {
              await actor(customer);
              return {
                data: await query(
                  "select user_id,parcel_id,user_data->>'normalizedParcelId' as bookmark, user_data->'normalizedParcel'->>'id' as identity from public.saved_properties where user_id=$1 and parcel_id=$2",
                  [customer, parcel],
                ),
                error: null,
              };
            },
          };
        },
        rpc(name, args) {
          assert.equal(name, "patch_saved_property_user_data_if_unchanged");
          assert.deepEqual(Object.keys(args.p_user_data_patch).sort(), [
            "normalizedParcel",
            "normalizedParcelId",
          ]);
          assert.deepEqual(args.p_expected, { normalizedParcelId: parcel });
          return {
            setHeader(_, v) {
              assert.equal(v, "Bearer synthetic");
              return this;
            },
            abortSignal() {
              return this;
            },
            then(resolve, reject) {
              patches++;
              one("select public.patch_saved_property_user_data_if_unchanged($1,$2,$3) as data", [
                args.p_parcel_id,
                args.p_user_data_patch,
                args.p_expected,
              ]).then(resolve, reject);
            },
          };
        },
      };
      const before = (await bookmark()).user_data;
      const save = () => saveMapPlot(customer, selected, new AbortController().signal, mapClient);
      assert.equal(await save(), "confirmed");
      const { normalizedParcel: identity, ...after } = (await bookmark()).user_data;
      assert.deepEqual(after, before);
      assert.equal(identity.id, parcel);
      assert.equal(await save(), "existing");
      assert.equal(patches, 1);
      await assert.rejects(
        query("select public.patch_saved_property_user_data_if_unchanged($1,$2,$3)", [
          parcel,
          { normalizedParcel: { id: "conflict" } },
          {},
        ]),
        (e) => e.code === "40001",
      );
      assert.equal((await checkout(request)).body.available, true);
      pass(
        "Legacy bookmark denied, repaired on exact map selection, other saved data preserved, concurrent overwrite rejected",
      );
    }
    const handoff = await checkout({
      ...brief,
      parcelId: parcel,
      propertyReferenceHint: "Wrong address from a link",
    });
    assert.equal(handoff.status, 200);
    let request = handoff.body.reviewRequestId;
    if (publicTest) {
      assert.notEqual(request, pilotRequest);
      const retry = () => checkout({ ...brief, parcelId: parcel });
      assert.equal((await retry()).body.reviewRequestId, request);
      const state = publicTest.getState();
      assert.equal(
        (await checkout({ ...brief, parcelId: parcel, context: "Changed" })).status,
        409,
      );
      for (const prior of [
        { payment_status: "paid" },
        { client_reference_id: other },
        { status: "complete" },
        { url: "https://example.invalid" },
      ]) {
        state.prior = prior;
        assert.equal((await retry()).status, 409);
      }
      assert.equal(state.minted.length, 1);
      await asService();
      const reserve = (owner, key) =>
        one(
          "insert into public.human_review_requests(user_id,parcel_id,focus,scope_acknowledged_at,public_checkout_link_id) values ($1,$2,'property_check',now(),'plink_fixture') returning id",
          [owner, key],
        );
      await assert.rejects(reserve(customer, parcel.toUpperCase()), (e) => e.code === "23505");
      const second = await reserve(other, parcel);
      assert.notEqual(second.id, request);
      const results = await Promise.allSettled([
        reserve(other, "another"),
        reserve(other, "another"),
      ]);
      assert.equal(results.filter((v) => v.status === "fulfilled").length, 1);
      assert.equal(results.find((v) => v.status === "rejected").reason.code, "23505");
      pass(
        "Public buyer resumed the same session, duplicate reservations blocked, different account allowed",
      );
      state.prior = { status: "expired", payment_status: "unpaid" };
      state.sessionOverrides = {
        id: "cs_live_replacement",
        url: "https://checkout.stripe.com/c/pay/cs_live_replacement#fixture",
      };
      const replacement = await retry();
      assert.equal(replacement.status, 200);
      assert.notEqual(replacement.body.reviewRequestId, request);
      assert.equal(
        (await one("select status from public.human_review_requests where id=$1", [request]))
          .status,
        "cancelled",
      );
      request = replacement.body.reviewRequestId;
      pilotEvent.id = replacement.body.sessionId;
      assert.equal(state.minted.length, 2);
      pass("Only a verified expired unpaid Stripe session releases a bound slot");
      publicTest.close();
    } else if (pilot) {
      assert.equal(request, pilotRequest);
      assert.equal((await checkout({ ...brief, parcelId: parcel })).status, 403);
      await asService();
      await assert.rejects(
        query(
          "insert into public.human_review_requests(id,user_id,parcel_id,focus,scope_acknowledged_at) values ($1,$2,$3,'property_check',now())",
          [request, customer, parcel],
        ),
        (e) => e.code === "23505",
      );
      pass("Invitation is consumed once and database refuses a second reservation");
    }
    if (pilot) {
      assert.equal(handoff.body.sessionId, "cs_live_isolatedJourney");
      assert.equal(
        handoff.body.url,
        "https://checkout.stripe.com/c/pay/cs_live_isolatedJourney#fixture",
      );
    } else assert.equal(new URL(handoff.body.url).searchParams.get("client_reference_id"), request);
    load("supabase/functions/easy-erf-stripe-webhook/index.ts");
    const event = { id: "cs_test_isolated_journey", ...pilotEvent, client_reference_id: request };
    if (pilot) {
      await actor(null);
      const access = await one(
        "select has_function_privilege('authenticated',p.oid,'execute') as buyer,has_function_privilege('anon',p.oid,'execute') as guest,has_function_privilege('service_role',p.oid,'execute') as service from pg_proc p where proname='record_easy_erf_hosted_payment'",
      );
      assert.deepEqual(access, { buyer: false, guest: false, service: true });
      const args = {
        p_request_id: request,
        p_session_id: event.id,
        p_price_id: "price_fixture",
        p_catalog_link_id: "plink_fixture",
        p_event_id: "evt_fixture",
        p_intent_id: "pi_fixture",
        p_customer_id: null,
        p_email: "other@example.invalid",
        p_name: null,
        p_user_id: customer,
        p_parcel_id: parcel,
        p_amount: 99900,
        p_currency: "zar",
        p_reference: "Erf " + erf + " · Portion 0 · " + parcel,
      };
      for (const patch of [
        { p_reference: "Erf " + erf + " · Portion 1 · " + parcel },
        { p_session_id: "cs_live_other" },
        { p_user_id: other },
        { p_price_id: "price_other" },
        { p_request_id: other },
        { p_parcel_id: "csg:lpi:c00000010000004300000" },
        { p_amount: 99800 },
        { p_currency: "usd" },
      ]) {
        await assert.rejects(
          admin.rpc("record_easy_erf_hosted_payment", { ...args, ...patch }),
          (e) => /binding mismatch|no rows/.test(e.message),
        );
      }
      assert.equal(
        (
          await one(
            "select count(*)::int n from public.report_orders where provider_order_ref=$1",
            [event.id],
          )
        ).n,
        0,
      );
      pass(
        "Server-only hosted payment rejected the wrong session, buyer, plot, brief, price, amount and currency before recording",
      );
    }
    if (publicTest) {
      for (const patch of [
        { id: "cs_live_wrong" },
        { client_reference_id: other },
        { amount_total: 99800 },
        { metadata: { ...event.metadata, price: "price_other" } },
      ]) {
        assert.equal((await webhook({ ...event, ...patch })).status, 409);
      }
      pass("Public webhook rejected mismatched amount, request, session and price");
    }
    const first = await webhook(event);
    assert.equal(first.status, 200);
    const order = first.body.orderId;
    assert.equal((await webhook(event)).body.orderId, order);
    if (publicTest) {
      await asService();
      await assert.rejects(
        one(
          "insert into public.human_review_requests(user_id,parcel_id,focus,scope_acknowledged_at,public_checkout_link_id) values ($1,$2,'property_check',now(),'plink_fixture') returning id",
          [customer, parcel],
        ),
        (e) => e.code === "23505",
      );
      pass(
        "Closing new sales still permits delayed payment confirmation and a paid plot cannot be charged again",
      );
    }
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
    if (pilot) {
      assert.equal(paid[0].payload.checkoutSource, "hosted_session");
      assert.equal(paid[0].payload.stripePriceId, "price_fixture");
      assert.ok(!("stripePaymentLinkId" in paid[0].payload));
      assert.equal(paid[0].review_request_id, request);
    }
    assert.ok(
      matchesCheckout(
        { owner: customer, request, parcel, mode: pilot ? "live" : "test", started: Date.now() },
        paidSummary,
      ),
    );
    assert.ok(
      matchesCheckout(
        { owner: customer, request, parcel, mode: pilot ? "live" : "test", started: Date.now() },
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
      bottomLine: "Synthetic reviewer summary for plot " + erf + ".",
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
      resolve(output, publicTest ? "public-journey.json" : "journey.json"),
      JSON.stringify(
        {
          checks,
          simulatedPilot: Boolean(pilot && !publicTest),
          simulatedPublic: Boolean(publicTest),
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
