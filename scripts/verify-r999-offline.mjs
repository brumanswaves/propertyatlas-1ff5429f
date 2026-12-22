// Execute the actual Edge handlers with synthetic SDK boundaries; no Deno/provider runtime.
import assert from "node:assert/strict";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { runInNewContext } from "node:vm";
import { createHash, webcrypto } from "node:crypto";
import ts from "typescript";
import "./verify-mobile-network.mjs";

const OWNER = "11111111-1111-4111-8111-111111111111";
const BRIEF = "22222222-2222-4222-8222-222222222222";
const ORDER = "33333333-3333-4333-8333-333333333333";
const PARCEL = "csg:lpi:c00000010000004200000";
const checks = [];
const sources = {};
let state;
let handler;
const settings = {
  STRIPE_SECRET_KEY: "synthetic-key",
  STRIPE_WEBHOOK_SECRET: "synthetic-signature-secret",
  SUPABASE_URL: "http://127.0.0.1:55433",
  SUPABASE_ANON_KEY: "synthetic-public-key",
  SUPABASE_SERVICE_ROLE_KEY: "synthetic-service-key",
  EASY_ERF_R999_PAYMENT_LINK_IDS: "plink_fixture",
  EASY_ERF_R999_CHECKOUT_MODE: "test",
};
const brief = {
  focus: "property_check",
  scopeAcknowledged: true,
  parcelId: PARCEL,
  propertyReferenceHint: "Synthetic parcel",
  context: "Synthetic research question",
};
function reset() {
  delete settings.EASY_ERF_R999_PUBLIC_PRICE_ID;
  settings.STRIPE_SECRET_KEY = "synthetic-key";
  delete settings.EASY_ERF_R999_LIVE_ENABLED;
  delete settings.EASY_ERF_R999_PILOT;
  settings.EASY_ERF_R999_CHECKOUT_MODE = "test";
  state = {
    calls: [],
    reserved: new Set(),
    expired: [],
    minted: [],
    sessionOverrides: {},
    inserts: [],
    rpcs: [],
    linkOverrides: {},
    itemOverrides: {},
    priceOverrides: {},
    quantity: 1,
    hasMore: false,
    amount: 99900,
    currency: "zar",
    mode: false,
    active: true,
    auth: true,
    signature: true,
    insertError: false,
    attachError: false,
    recordError: false,
    saved: {
      parcel_id: PARCEL,
      user_id: OWNER,
      identity: PARCEL,
      lpi: PARCEL.split(":")[2].toUpperCase(),
      source: "csg",
      erf: "42",
      portion: "0",
    },
    lookupError: false,
  };
}
class SyntheticStripe {
  static createSubtleCryptoProvider() {
    return {};
  }
  paymentLinks = {
    retrieve: async (id, params) => {
      state.calls.push(["retrieve", id]);
      const link = {
        active: state.active,
        livemode: state.mode,
        url: "https://buy.stripe.com/synthetic",
        allow_promotion_codes: false,
        automatic_tax: { enabled: false },
        shipping_options: [],
        optional_items: null,
        managed_payments: null,
        ...state.linkOverrides,
      };
      // Stripe omits includable optional_items unless explicitly expanded.
      if (!params?.expand?.includes("optional_items")) delete link.optional_items;
      return link;
    },
    listLineItems: async (id, params) => {
      assert.deepEqual(Array.from(params.expand), ["data.price.currency_options"]);
      state.calls.push(["lineItems", id]);
      return {
        has_more: state.hasMore,
        data: [
          {
            quantity: state.quantity,
            adjustable_quantity: null,
            amount_subtotal: 99900,
            amount_total: 99900,
            amount_tax: 0,
            amount_discount: 0,
            currency: "zar",
            ...state.itemOverrides,
            price: {
              unit_amount: state.amount,
              currency: state.currency,
              type: "one_time",
              billing_scheme: "per_unit",
              custom_unit_amount: null,
              transform_quantity: null,
              currency_options: { zar: { unit_amount: 99900, custom_unit_amount: null } },
              ...state.priceOverrides,
            },
          },
        ],
      };
    },
  };
  checkout = {
    sessions: {
      create: async (params, options) => {
        const publicSale = Boolean(settings.EASY_ERF_R999_PUBLIC_PRICE_ID);
        const pilot = publicSale
          ? {
              requestId: params.client_reference_id,
              priceId: "price_fixture",
              ownerId: OWNER,
              parcelId: PARCEL,
            }
          : JSON.parse(settings.EASY_ERF_R999_PILOT);
        assert.equal(params.client_reference_id, pilot.requestId);
        assert.equal(options.idempotencyKey, "easy-erf-review-" + pilot.requestId);
        assert.deepEqual(JSON.parse(JSON.stringify(params.line_items)), [
          { price: "price_fixture", quantity: 1 },
        ]);
        assert.deepEqual(Array.from(params.payment_method_types), ["card"]);
        assert.equal(params.mode, "payment");
        assert.equal(params.currency, "zar");
        assert.equal(params.adaptive_pricing.enabled, false);
        assert.equal(params.allow_promotion_codes, false);
        assert.equal(params.automatic_tax.enabled, false);
        assert.equal(params.success_url, "https://easyerf.co.za/orders?payment=received");
        assert.equal(params.cancel_url, "https://easyerf.co.za/orders");
        assert.equal(
          params.metadata.offer,
          publicSale ? "easy_erf_r999_public_v1" : "easy_erf_r999_v1",
        );
        assert.equal(params.metadata.price, pilot.priceId);
        assert.ok(!JSON.stringify(params).includes(pilot.parcelId));
        assert.ok(!JSON.stringify(params).includes(pilot.ownerId));
        assert.ok(!JSON.stringify(params).includes("@"));
        const lifetime = params.expires_at - Math.floor(Date.now() / 1000);
        assert.ok(lifetime >= 1800 && lifetime <= 1860);
        state.minted.push(params);
        if (state.createError) throw Error("synthetic outage");
        return {
          ...hosted(),
          metadata: params.metadata,
          status: "open",
          payment_status: "unpaid",
          expires_at: params.expires_at,
          payment_intent: null,
          client_reference_id: params.client_reference_id,
          success_url: params.success_url,
          allow_promotion_codes: params.allow_promotion_codes,
          adaptive_pricing: params.adaptive_pricing,
          automatic_tax: params.automatic_tax,
          url: "https://checkout.stripe.com/c/pay/cs_live_isolatedJourney#fixture",
          ...state.sessionOverrides,
        };
      },
      retrieve: async (id) => {
        const params = state.minted[0];
        return {
          ...hosted(),
          id,
          status: "open",
          payment_status: "unpaid",
          metadata: params.metadata,
          client_reference_id: params.client_reference_id,
          expires_at: params.expires_at,
          success_url: params.success_url,
          url: "https://checkout.stripe.com/c/pay/cs_live_isolatedJourney#fixture",
          ...state.prior,
        };
      },
      expire: async (id) => {
        state.expired.push(id);
      },
    },
  };
  webhooks = {
    constructEventAsync: async (raw, signature) => {
      assert.equal(
        raw,
        state.rawBody,
        "Handler must pass the exact raw body to signature verification",
      );
      if (!state.signature || signature !== "synthetic-valid")
        throw new Error("Synthetic invalid signature");
      return state.event;
    },
  };
}
const admin = {
  auth: {
    getUser: async () => ({
      data: {
        user: state.auth
          ? {
              id: OWNER,
              email: "owner@example.invalid",
              email_confirmed_at: state.unconfirmed ? null : "synthetic",
            }
          : null,
      },
      error: null,
    }),
  },
  from(table) {
    if (table === "saved_properties") {
      const filters = {};
      return {
        select(fields) {
          assert.ok(!fields.includes("*") && !fields.split(",").includes("user_data"));
          return this;
        },
        eq(column, value) {
          filters[column] = value;
          return this;
        },
        async maybeSingle() {
          assert.equal(filters.user_id, OWNER);
          assert.equal(filters.parcel_id, PARCEL);
          return { data: state.saved, error: state.readError ? { code: "SYNTHETIC" } : null };
        },
      };
    }
    assert.equal(table, "human_review_requests", "No unrelated/private source reads");
    let inserted, binding;
    const query = {
      update(row) {
        binding = row;
        return query;
      },
      is(key, value) {
        assert.equal(key, "stripe_checkout_session_id");
        assert.equal(value, null);
        return query;
      },
      insert(row) {
        inserted = row;
        state.inserts.push(row);
        return query;
      },
      select() {
        return query;
      },
      eq(key, value) {
        if (binding && key !== "id") {
          assert.equal(
            value,
            { user_id: OWNER, parcel_id: PARCEL, status: "checkout_started" }[key],
          );
          return query;
        }
        assert.equal(key, "id");
        assert.equal(value, BRIEF);
        return query;
      },
      async single() {
        if (binding) {
          assert.ok(state.reserved.has(BRIEF));
          assert.equal(binding.stripe_checkout_session_id, "cs_live_isolatedJourney");
          assert.equal(binding.stripe_checkout_price_id, "price_fixture");
          return state.bindError ? { error: {} } : { data: { id: BRIEF, ...binding }, error: null };
        }
        assert.ok(inserted);
        if (inserted.id) {
          assert.equal(inserted.id, BRIEF);
          if (state.reserved.has(inserted.id)) return { data: null, error: { code: "23505" } };
          state.reserved.add(inserted.id);
        }
        return {
          data: state.insertError ? null : { id: BRIEF },
          error: state.insertError ? {} : null,
        };
      },
      async maybeSingle() {
        if (state.mode)
          return {
            data: state.reserved.has(BRIEF) ? { id: BRIEF } : null,
            error: state.lookupError ? {} : null,
          };
        return {
          data: state.lookupError
            ? null
            : {
                id: state.mismatch ? ORDER : BRIEF,
                user_id: OWNER,
                parcel_id: PARCEL,
                property_reference_hint: state.hint || "Synthetic parcel",
              },
          error: state.lookupError ? { code: "SYNTHETIC" } : null,
        };
      },
    };
    return query;
  },
  async rpc(name, args) {
    state.rpcs.push({ name, args });
    assert.ok(
      [
        "record_easy_erf_stripe_payment",
        "attach_easy_erf_human_review_request",
        "record_easy_erf_hosted_payment",
      ].includes(name),
    );
    const error = (name.startsWith("record_") ? state.recordError : state.attachError)
      ? { code: "SYNTHETIC" }
      : null;
    return { data: ORDER, error };
  },
};
function load(path) {
  const filename = resolve(path);
  const source = readFileSync(filename, "utf8");
  sources[path] = createHash("sha256").update(source).digest("hex");
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  runInNewContext(
    code,
    {
      module,
      exports: module.exports,
      Request,
      Response,
      URL,
      Date,
      Error,
      Set,
      crypto: webcrypto,
      console: { log() {} },
      Deno: {
        env: { get: (name) => settings[name] },
        serve: (value) => {
          handler = value;
        },
      },
      require: (name) => {
        if (name.startsWith("npm:@supabase/")) return { createClient: () => admin };
        if (name.startsWith("npm:stripe@")) return { __esModule: true, default: SyntheticStripe };
        assert.ok(
          name.startsWith("../_shared/") || name === "./easyErfStripePaymentContract.ts",
          `Unexpected dependency ${name}`,
        );
        return load(resolve(dirname(filename), name));
      },
    },
    { filename },
  );
  return module.exports;
}
async function check(name, action) {
  reset();
  await action();
  checks.push(name);
  console.log(`PASS ${name}`);
}
async function checkout(body = brief, authorization = "Bearer synthetic-owner") {
  const response = await handler(
    new Request("http://127.0.0.1/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json", authorization },
      body: JSON.stringify(body),
    }),
  );
  return { status: response.status, body: await response.json() };
}
load("supabase/functions/easy-erf-r999-checkout/index.ts");
await check(
  "authenticated checkout retains owner/parcel/context internally and exports only opaque ID",
  async () => {
    const result = await checkout();
    assert.equal(result.status, 200);
    assert.equal(result.body.mode, "test");
    assert.equal(state.inserts.length, 1);
    assert.equal(state.inserts[0].user_id, OWNER);
    assert.equal(state.inserts[0].parcel_id, PARCEL);
    assert.equal(state.inserts[0].context, brief.context);
    assert.equal(state.inserts[0].property_reference_hint, "Erf 42 · Portion 0 · " + PARCEL);
    const url = new URL(result.body.url);
    assert.equal(url.searchParams.get("client_reference_id"), BRIEF);
    assert.ok(!url.toString().includes(PARCEL));
    assert.ok(!url.toString().includes("research"));
  },
);
await check("scope/parcel/identity gates reject before any brief write", async () => {
  for (const [body, auth, status] of [
    [{ ...brief, scopeAcknowledged: false }, "Bearer synthetic", 400],
    [{ ...brief, parcelId: "1570" }, "Bearer synthetic", 400],
    [{ ...brief, parcelId: "csg:lpi:unknown" }, "Bearer synthetic", 400],
    [{ ...brief, parcelId: "csg:lpi:c00000010000000000000" }, "Bearer synthetic", 400],
    [brief, "", 401],
  ]) {
    assert.equal((await checkout(body, auth)).status, status);
  }
  state.auth = false;
  assert.equal((await checkout()).status, 401);
  assert.equal(state.inserts.length, 0);
  assert.equal(state.calls.length, 0);
});
await check(
  "no checkout unless the exact saved map record belongs to the signed-in buyer",
  async () => {
    const original = state.saved;
    for (const mismatch of [
      null,
      { identity: "wrong" },
      { lpi: "unrelated" },
      { lpi: null },
      { portion: "999999" },
      { user_id: ORDER },
      { parcel_id: "other" },
      { source: "manual" },
      { erf: "43" },
      { portion: "1" },
    ]) {
      state.saved = mismatch && { ...original, ...mismatch };
      assert.equal((await checkout()).status, 409);
    }
    state.saved = original;
    state.readError = true;
    assert.equal((await checkout()).status, 503);
    assert.equal(state.calls.length, 0);
    assert.equal(state.inserts.length, 0);
  },
);
for (const [name, change] of [
  [
    "quantity two",
    () => {
      state.quantity = 2;
    },
  ],
  [
    "missing quantity",
    () => {
      state.quantity = null;
    },
  ],
  [
    "truncated item list",
    () => {
      state.hasMore = true;
    },
  ],
  [
    "wrong price",
    () => {
      state.amount = 199800;
    },
  ],
  [
    "wrong currency",
    () => {
      state.currency = "usd";
    },
  ],
  [
    "wrong mode",
    () => {
      state.mode = true;
    },
  ],
  [
    "inactive link",
    () => {
      state.active = false;
    },
  ],
])
  await check(`checkout rejects ${name} without writing`, async () => {
    change();
    assert.equal((await checkout()).status, 503);
    assert.equal(state.inserts.length, 0);
  });
for (const [name, target, overrides] of [
  ["promotions", "linkOverrides", { allow_promotion_codes: true }],
  ["automatic tax", "linkOverrides", { automatic_tax: { enabled: true } }],
  ["shipping", "linkOverrides", { shipping_options: [{}] }],
  ["upsells", "linkOverrides", { optional_items: [{}] }],
  ["unknown upsells", "linkOverrides", { optional_items: undefined }],
  ["managed payments", "linkOverrides", { managed_payments: { enabled: true } }],
  ["adjustable quantity", "itemOverrides", { adjustable_quantity: { enabled: true } }],
  ["discount", "itemOverrides", { amount_discount: 100 }],
  ["tax", "itemOverrides", { amount_tax: 100 }],
  ["wrong computed total", "itemOverrides", { amount_total: 100000 }],
  ["unknown computed total", "itemOverrides", { amount_total: undefined }],
  ["tax rates", "itemOverrides", { taxes: [{}] }],
  ["discount records", "itemOverrides", { discounts: [{}] }],
  ["custom amount", "priceOverrides", { custom_unit_amount: {} }],
  ["quantity transform", "priceOverrides", { transform_quantity: {} }],
  ["unexpanded currencies", "priceOverrides", { currency_options: undefined }],
  ["alternate currency", "priceOverrides", { currency_options: { usd: { unit_amount: 99900 } } }],
])
  await check(`checkout rejects ${name} before any brief insert or URL`, async () => {
    state[target] = overrides;
    const result = await checkout();
    assert.equal(result.status, 503);
    assert.equal(result.body.url, undefined);
    assert.equal(state.inserts.length, 0);
  });
await check("unarmed/invalid mode cannot contact synthetic Stripe or write", async () => {
  for (const mode of ["live", "invalid"]) {
    settings.EASY_ERF_R999_CHECKOUT_MODE = mode;
    assert.equal((await checkout()).status, 503);
  }
  assert.equal(state.calls.length, 0);
  assert.equal(state.inserts.length, 0);
});
await check("brief persistence failure never returns a checkout URL", async () => {
  state.insertError = true;
  const result = await checkout();
  assert.equal(result.status, 500);
  assert.equal(result.body.url, undefined);
});
const inquiry = { action: "pilot_availability", parcelId: PARCEL };
const now = Math.floor(Date.now() / 1000);
function pilotConfig(overrides = {}) {
  return JSON.stringify({
    ownerId: OWNER,
    parcelId: PARCEL,
    portion: 0,
    requestId: BRIEF,
    opensAtMs: (now - 10) * 1000,
    closesAtMs: (now + 890) * 1000,
    linkId: "plink_fixture",
    priceId: "price_fixture",
    ...overrides,
  });
}
function hosted() {
  return {
    object: "checkout.session",
    id: "cs_live_isolatedJourney",
    mode: "payment",
    status: "complete",
    livemode: true,
    created: now,
    payment_link: null,
    client_reference_id: BRIEF,
    amount_total: 99900,
    amount_subtotal: 99900,
    currency: "zar",
    adaptive_pricing: { enabled: false },
    metadata: { offer: "easy_erf_r999_v1", price: "price_fixture" },
    payment_intent: "pi_fixture",
    total_details: { amount_tax: 0, amount_discount: 0, amount_shipping: 0 },
  };
}
function preparePublic() {
  preparePilot();
  delete settings.EASY_ERF_R999_PILOT;
  settings.STRIPE_SECRET_KEY = ["sk", "live", "synthetic"].join("_");
  settings.EASY_ERF_R999_PUBLIC_PRICE_ID = "price_fixture";
}
function preparePilot() {
  settings.EASY_ERF_R999_CHECKOUT_MODE = "live";
  settings.EASY_ERF_R999_LIVE_ENABLED = "true";
  settings.EASY_ERF_R999_PILOT = pilotConfig();
  state.mode = true;
  state.linkOverrides = {
    id: "plink_fixture",
    active: false,
    restrictions: null,
    after_completion: {
      type: "redirect",
      redirect: { url: "https://easyerf.co.za/orders?payment=received" },
    },
  };
  state.priceOverrides = { id: "price_fixture", livemode: true, active: true };
}
await check(
  "no URL, brief, provider call or availability outside the exact invitation",
  async () => {
    assert.equal((await checkout(inquiry)).body.available, false);
    preparePilot();
    settings.EASY_ERF_R999_LIVE_ENABLED = "false";
    assert.equal((await checkout(inquiry)).body.available, false);
    assert.equal((await checkout()).status, 503);
    preparePilot();
    for (const config of [
      undefined,
      "{",
      "null",
      pilotConfig({ ownerId: ORDER }),
      pilotConfig({ parcelId: PARCEL.replace("42", "43") }),
      pilotConfig({ portion: 1 }),
      pilotConfig({ requestId: OWNER }),
      pilotConfig({ linkId: "plink_other" }),
      pilotConfig({ opensAtMs: (now + 60) * 1000 }),
      pilotConfig({ closesAtMs: now * 1000 }),
      pilotConfig({ closesAtMs: (now + 891) * 1000 }),
      pilotConfig({ closesAtMs: "tomorrow" }),
    ]) {
      settings.EASY_ERF_R999_PILOT = config;
      assert.deepEqual((await checkout(inquiry)).body, { ok: true, available: false });
      assert.equal((await checkout()).status, 403);
    }
    preparePilot();
    state.unconfirmed = true;
    assert.equal((await checkout()).status, 403);
    state.unconfirmed = false;
    state.lookupError = true;
    assert.equal((await checkout(inquiry)).body.available, false);
    assert.equal((await checkout()).status, 403);
    assert.equal(state.calls.length + state.inserts.length, 0);
  },
);
await check(
  "invitation lookup reads the exact saved plot without consent, URL or writes",
  async () => {
    preparePilot();
    assert.equal((await checkout(inquiry, "")).status, 401);
    assert.equal((await checkout({ ...inquiry, ...brief })).status, 400);
    const { body } = await checkout(inquiry);
    assert.deepEqual(Object.keys(body).sort(), [
      "available",
      "ok",
      "ownerId",
      "parcelId",
      "property",
      "remainingMs",
    ]);
    assert.equal(body.available, true);
    assert.equal(body.ownerId, OWNER);
    assert.equal(body.parcelId, PARCEL);
    assert.equal(body.property, "Erf 42 · Portion 0");
    assert.ok(body.remainingMs > 0 && body.remainingMs <= 900000);
    state.saved.portion = "1";
    assert.equal((await checkout(inquiry)).status, 409);
    assert.equal((await checkout()).status, 409);
    assert.equal(state.calls.length + state.inserts.length, 0);
  },
);
await check(
  "pilot rejects changed or reopened link, wrong return destination or price",
  async () => {
    for (const patch of [
      { id: "plink_other" },
      { after_completion: null },
      {
        after_completion: {
          type: "redirect",
          redirect: { url: "https://example.invalid/orders?payment=received" },
        },
      },
      { active: true },
      { active: undefined },
    ]) {
      preparePilot();
      Object.assign(state.linkOverrides, patch);
      assert.equal((await checkout()).status, 503);
    }
    for (const patch of [{ id: "price_other" }, { active: false }, { livemode: false }]) {
      preparePilot();
      Object.assign(state.priceOverrides, patch);
      assert.equal((await checkout()).status, 503);
    }
    assert.equal(state.inserts.length, 0);
  },
);
await check("racing submissions yield only one checkout URL and no reissue", async () => {
  preparePilot();
  const results = await Promise.all([checkout(), checkout()]);
  assert.deepEqual(results.map((x) => x.status).sort(), [200, 403]);
  assert.equal(state.reserved.size, 1);
  const success = results.find((x) => x.status === 200).body;
  assert.equal(success.mode, "live");
  assert.equal(success.reviewRequestId, BRIEF);
  assert.equal(success.url, "https://checkout.stripe.com/c/pay/cs_live_isolatedJourney#fixture");
  assert.equal(success.sessionId, "cs_live_isolatedJourney");
  assert.equal(state.minted.length, 1);
  assert.equal((await checkout(inquiry)).body.available, false);
  assert.equal((await checkout()).status, 403);
});
await check(
  "the g/pay hosted page is bound once and returned with its fragment intact",
  async () => {
    preparePilot();
    const url = "https://checkout.stripe.com/g/pay/cs_live_isolatedJourney#fixture";
    state.sessionOverrides = { url };
    const result = await checkout();
    assert.equal(result.status, 200);
    assert.equal(result.body.sessionId, "cs_live_isolatedJourney");
    assert.equal(result.body.url, url);
    assert.deepEqual(state.expired, []);
    assert.equal((await checkout()).status, 403);
    assert.equal(state.minted.length, 1);
  },
);
await check(
  "no unsafe or unbound URL leaves the server and any owned open session is expired",
  async () => {
    for (const patch of [
      { amount_total: 99800 },
      { amount_subtotal: 100000 },
      { total_details: null },
      { currency: "usd" },
      { adaptive_pricing: { enabled: true } },
      { adaptive_pricing: undefined },
      { allow_promotion_codes: true },
      { payment_link: "plink_other" },
      { metadata: null },
      { expires_at: 1 },
      { created: now + 891 },
      { payment_status: "paid" },
      { success_url: "https://example.invalid" },
      { url: "https://checkout.stripe.com/c/pay/cs_live_other" },
      { url: "https://checkout.stripe.com/g/pay/cs_live_other" },
      { url: "https://checkout.stripe.com/g/pay/cs_test_isolatedJourney" },
      { url: "https://checkout.stripe.com/g/pay/cs_live_isolatedJourney?unexpected=1" },
      { url: "https://checkout.stripe.com/g/pay/cs_live_isolatedJourney/extra" },
      { url: "https://checkout.stripe.com/other/../g/pay/cs_live_isolatedJourney" },
      { url: "https://user@checkout.stripe.com/g/pay/cs_live_isolatedJourney" },
      { url: "https://checkout.stripe.com:444/g/pay/cs_live_isolatedJourney" },
      { url: null },
      { url: "https://checkout.stripe.com/x/pay/cs_live_isolatedJourney" },
      { url: "https://checkout.stripe.com.example.invalid/g/pay/cs_live_isolatedJourney" },
      { url: "https://checkout.stripe.com.example.invalid/c/pay/cs_live_isolatedJourney" },
    ]) {
      reset();
      preparePilot();
      state.sessionOverrides = patch;
      const response = await checkout();
      assert.equal(response.status, 503);
      assert.equal(response.body.url, undefined);
      assert.deepEqual(state.expired, ["cs_live_isolatedJourney"]);
    }
    reset();
    preparePilot();
    state.bindError = true;
    assert.equal((await checkout()).status, 503);
    assert.equal((await checkout()).status, 403);
    assert.deepEqual(state.expired, ["cs_live_isolatedJourney"]);
    reset();
    preparePilot();
    state.createError = true;
    assert.equal((await checkout()).status, 503);
    assert.equal((await checkout()).status, 403);
    assert.equal(state.minted.length, 1);
    assert.equal(state.expired.length, 0);
  },
);
await check(
  "public access is explicit, read-only, and independent of the private invitation",
  async () => {
    const status = { action: "public_status" };
    const inquiry = { action: "public_availability", parcelId: PARCEL };
    preparePublic();
    assert.equal((await checkout(status, "")).body.available, true);
    assert.equal((await checkout(inquiry, "")).status, 401);
    assert.equal((await checkout({ ...inquiry, ...brief })).status, 400);
    assert.equal((await checkout(inquiry)).body.property, "Erf 42 · Portion 0 · " + PARCEL);
    assert.equal((await checkout({ ...brief, scopeAcknowledged: false })).status, 400);
    state.unconfirmed = true;
    assert.equal((await checkout()).status, 403);
    state.unconfirmed = false;
    for (const patch of [
      { EASY_ERF_R999_PILOT: pilotConfig() },
      { EASY_ERF_R999_LIVE_ENABLED: "false" },
      { EASY_ERF_R999_PUBLIC_PRICE_ID: "invalid" },
      { STRIPE_SECRET_KEY: "synthetic-key" },
    ]) {
      preparePublic();
      Object.assign(settings, patch);
      assert.equal((await checkout(status)).body.available, false);
      assert.ok((await checkout()).status >= 400);
    }
    assert.equal(state.inserts.length + state.calls.length, 0);
  },
);
await check("wrong public price or active standalone link cannot start checkout", async () => {
  preparePublic();
  state.priceOverrides.id = "price_other";
  assert.equal((await checkout()).status, 503);
  preparePublic();
  state.linkOverrides.active = true;
  assert.equal((await checkout()).status, 503);
  assert.equal(state.inserts.length + state.minted.length, 0);
});
load("supabase/functions/easy-erf-stripe-webhook/index.ts");
async function webhook(
  overrides = {},
  eventType = "checkout.session.completed",
  signature = "synthetic-valid",
) {
  state.event = {
    id: "evt_fixture",
    livemode: overrides.livemode === true,
    type: eventType,
    data: {
      object: {
        id: "cs_fixture",
        object: "checkout.session",
        mode: "payment",
        payment_status: "paid",
        payment_link: "plink_fixture",
        amount_total: 99900,
        currency: "zar",
        livemode: false,
        client_reference_id: BRIEF,
        customer_details: { email: "different@example.invalid" },
        ...overrides,
      },
    },
  };
  state.rawBody = JSON.stringify(state.event);
  const response = await handler(
    new Request("http://127.0.0.1/webhook", {
      method: "POST",
      headers: { "stripe-signature": signature },
      body: state.rawBody,
    }),
  );
  return { status: response.status, body: await response.json() };
}
await check(
  "LIVE pilot refuses unbound or out-of-window payments before any order write",
  async () => {
    settings.EASY_ERF_R999_CHECKOUT_MODE = "live";
    const event = hosted();
    assert.equal((await webhook(event)).status, 409);
    settings.EASY_ERF_R999_PILOT = pilotConfig();
    state.hint = "Erf 42 · Portion 0 · " + PARCEL;
    for (const patch of [
      { created: now - 11 },
      { created: now + 890 },
      { client_reference_id: null },
      { livemode: false },
      { created: undefined },
      { amount_total: 99901 },
      { amount_subtotal: 100000 },
      { metadata: { offer: "easy_erf_r999_v1", price: "price_other" } },
      { currency: "usd" },
      { payment_link: "plink_fixture" },
      { payment_intent: null },
      { presentment_details: {} },
      { status: "open" },
    ]) {
      assert.equal((await webhook({ ...event, ...patch })).status, 409);
    }
    assert.equal((await webhook({ livemode: true, created: now })).status, 409);
    assert.equal((await webhook(event, undefined, "")).status, 400);
    assert.equal((await webhook({ ...event, payment_status: "unpaid" })).body.recorded, false);
    assert.equal(state.rpcs.length, 0);
  },
);
await check(
  "delayed signed event uses the original session time and saved account after disarm",
  async () => {
    settings.EASY_ERF_R999_CHECKOUT_MODE = "live";
    settings.EASY_ERF_R999_LIVE_ENABLED = "false";
    settings.EASY_ERF_R999_PILOT = pilotConfig({
      opensAtMs: (now - 1000) * 1000,
      closesAtMs: (now - 100) * 1000,
    });
    state.hint = "Erf 42 · Portion 0 · " + PARCEL;
    const result = await webhook(
      { ...hosted(), created: now - 500 },
      "checkout.session.async_payment_succeeded",
    );
    assert.equal(result.body.recorded, true);
    assert.equal(state.rpcs[0].name, "record_easy_erf_hosted_payment");
    assert.equal(state.rpcs[0].args.p_user_id, OWNER);
    assert.equal(state.rpcs[0].args.p_parcel_id, PARCEL);
  },
);
for (const type of ["checkout.session.completed", "checkout.session.async_payment_succeeded"])
  await check(
    `${type} records exact authenticated brief owner/parcel before attachment`,
    async () => {
      const result = await webhook({}, type);
      assert.equal(result.status, 200);
      assert.equal(result.body.recorded, true);
      assert.equal(state.rpcs.length, 2);
      assert.equal(state.rpcs[0].args.p_matched_user_id, OWNER);
      assert.equal(state.rpcs[0].args.p_matched_parcel_id, PARCEL);
      assert.equal(state.rpcs[0].args.p_amount_total, 99900);
      assert.equal(state.rpcs[1].args.p_report_order_id, ORDER);
      assert.equal(state.rpcs[1].args.p_review_request_id, BRIEF);
    },
  );
await check("unsigned/invalid signature cannot record payment", async () => {
  assert.equal((await webhook({}, undefined, "")).status, 400);
  state.signature = false;
  assert.equal((await webhook()).status, 400);
  assert.equal(state.rpcs.length, 0);
});
await check("unpaid/unrelated events never record or grant delivery", async () => {
  for (const [overrides, type] of [
    [{ payment_status: "unpaid" }, undefined],
    [{ payment_link: "plink_other" }, undefined],
    [{}, "payment_intent.created"],
  ]) {
    assert.equal((await webhook(overrides, type)).body.recorded, false);
  }
  assert.equal(state.rpcs.length, 0);
});
await check("wrong total/currency fails closed before order recording", async () => {
  for (const override of [{ amount_total: 199800 }, { amount_total: 99800 }, { currency: "usd" }])
    assert.equal((await webhook(override)).status, 400);
  assert.equal(state.rpcs.length, 0);
});
await check(
  "temporary brief read failure never falls through to another payment match",
  async () => {
    state.lookupError = true;
    const result = await webhook();
    assert.equal(result.status, 503);
    assert.equal(result.body.recorded, false);
    assert.equal(state.rpcs.length, 0);
  },
);
await check("mismatched investigation response never records or attaches an order", async () => {
  state.mismatch = true;
  const result = await webhook();
  assert.equal(result.status, 409);
  assert.equal(result.body.recorded, false);
  assert.equal(state.rpcs.length, 0);
});
await check("attachment failure reports recorded payment honestly for retry", async () => {
  state.attachError = true;
  const result = await webhook();
  assert.equal(result.status, 500);
  assert.equal(result.body.recorded, true);
});
await check("payment persistence failure cannot claim recorded order", async () => {
  state.recordError = true;
  const result = await webhook();
  assert.equal(result.status, 500);
  assert.equal(result.body.recorded, false);
  assert.equal(state.rpcs.length, 1);
});
if (process.env.EASY_ERF_PGLITE_MODULE) {
  const { runJourney } = await import("./verify-r999-journey.mjs");
  const pilot = process.env.EASY_ERF_SYNTHETIC_LPI
    ? (ownerId, parcelId, requestId) => {
        preparePilot();
        settings.EASY_ERF_R999_PILOT = pilotConfig({ ownerId, parcelId, requestId });
        return hosted();
      }
    : null;
  await runJourney({ load, reset, admin, checkout, webhook, brief, pilot });
  if (pilot)
    await runJourney({
      load,
      reset,
      admin,
      checkout,
      webhook,
      brief,
      pilot: () => {
        preparePublic();
        return {
          ...hosted(),
          metadata: { offer: "easy_erf_r999_public_v1", price: "price_fixture" },
        };
      },
      publicTest: {
        getState: () => state,
        close: () => {
          settings.EASY_ERF_R999_LIVE_ENABLED = "false";
          delete settings.EASY_ERF_R999_PUBLIC_PRICE_ID;
        },
      },
    });
}
const output = resolve(process.env.EASY_ERF_BROWSER_ARTIFACTS || "artifacts/r999-offline");
mkdirSync(output, { recursive: true });
writeFileSync(
  resolve(output, "edge-handlers.json"),
  JSON.stringify(
    {
      checks,
      sources,
      providerRequests: 0,
      databaseWrites: 0,
      result: "synthetic handler checks passed",
      limitations:
        "Actual source transpiled to Node; SDK/auth/signature/database boundaries synthetic. Not Stripe cryptographic verification, Deno integration, SQL/RLS, payment, email, human-review usefulness or live acceptance.",
    },
    null,
    2,
  ),
);
