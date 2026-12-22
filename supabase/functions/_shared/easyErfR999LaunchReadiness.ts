import {
  EASY_ERF_R999_AMOUNT_TOTAL,
  EASY_ERF_R999_CURRENCY,
} from "./easyErfStripePaymentContract.ts";

export const EASY_ERF_LIVE_SITE_HOST = "easyerf.co.za";
export const EASY_ERF_R999_RETURN_URL = "https://easyerf.co.za/orders?payment=received";
export const EASY_ERF_REQUIRED_WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
] as const;

export type EasyErfCheckoutMode = "test" | "live" | "invalid";
export type EasyErfStripeKeyMode = "test" | "live" | "missing" | "unknown";
export type EasyErfLaunchCheckStatus = "pass" | "fail" | "unknown";
export type EasyErfLaunchState =
  | "invalid_configuration"
  | "test_mode"
  | "live_disarmed_blocked"
  | "live_disarmed_preflight_passed"
  | "live_armed_blocked"
  | "live_armed_preflight_passed";

export type EasyErfLaunchCheck = {
  id: string;
  label: string;
  status: EasyErfLaunchCheckStatus;
  detail: string;
  blocking: boolean;
  inspectable: boolean;
};

export type EasyErfLaunchEnvironment = {
  checkoutMode: EasyErfCheckoutMode;
  liveArmed: boolean;
  stripeKeyConfigured: boolean;
  stripeKeyMode: EasyErfStripeKeyMode;
  webhookSecretConfigured: boolean;
  acceptedPaymentLinkCount: number;
};

export type EasyErfPaymentLinkInspection = {
  contractValid: boolean;
  returnUrlValid: boolean;
  inactivePriceSource?: boolean;
};

export type EasyErfWebhookInspection = {
  endpointFound: boolean;
  enabled: boolean;
  modeMatches: boolean;
  requiredEventsPresent: boolean;
};

export type EasyErfStripeAccountInspection = {
  accountId: string | null;
  nameStatus: EasyErfLaunchCheckStatus;
  businessUrlStatus: EasyErfLaunchCheckStatus;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  requirementsClear: boolean;
  detailsSubmitted: boolean;
};

export type EasyErfLaunchReadiness = {
  state: EasyErfLaunchState;
  checkoutMode: EasyErfCheckoutMode;
  liveArmed: boolean;
  liveCheckoutGateOpen: boolean;
  inspectablePreflightPassed: boolean;
  readyForControlledSignatureTest: boolean;
  signatureSecretMatch: "not_verified";
  checks: EasyErfLaunchCheck[];
};

type PaymentLinkProbe = {
  active?: boolean;
  livemode?: boolean;
  url?: string | null;
  allow_promotion_codes?: boolean;
  automatic_tax?: { enabled?: boolean } | null;
  shipping_options?: readonly unknown[] | null;
  optional_items?: readonly unknown[] | null;
  managed_payments?: { enabled?: boolean } | null;
  after_completion?: {
    type?: string | null;
    redirect?: { url?: string | null } | null;
  } | null;
};

type LineItemProbe = {
  quantity?: number | null;
  adjustable_quantity?: { enabled?: boolean } | null;
  amount_subtotal?: number;
  amount_total?: number;
  amount_tax?: number;
  amount_discount?: number;
  currency?: string;
  taxes?: readonly unknown[];
  discounts?: readonly unknown[];
  price?:
    | string
    | {
        unit_amount?: number | null;
        currency?: string | null;
        type?: string | null;
        billing_scheme?: string;
        custom_unit_amount?: unknown;
        transform_quantity?: unknown;
        currency_options?: Record<
          string,
          { unit_amount?: number | null; custom_unit_amount?: unknown }
        >;
      }
    | null;
};

type WebhookEndpointProbe = {
  url?: string | null;
  status?: string | null;
  livemode?: boolean;
  enabled_events?: readonly string[] | null;
};

type StripeAccountProbe = {
  id?: string | null;
  business_profile?: {
    name?: string | null;
    url?: string | null;
  } | null;
  charges_enabled?: boolean;
  payouts_enabled?: boolean;
  details_submitted?: boolean;
  requirements?: {
    currently_due?: readonly unknown[] | null;
    past_due?: readonly unknown[] | null;
    disabled_reason?: string | null;
  } | null;
};

export function resolveEasyErfCheckoutMode(raw: string | undefined): EasyErfCheckoutMode {
  const value = raw?.trim().toLowerCase();
  if (!value || value === "test") return "test";
  if (value === "live") return "live";
  return "invalid";
}

export function classifyEasyErfStripeKey(raw: string | undefined): EasyErfStripeKeyMode {
  const value = raw?.trim();
  if (!value) return "missing";
  if (/^(?:sk|rk)_live_/i.test(value)) return "live";
  if (/^(?:sk|rk)_test_/i.test(value)) return "test";
  return "unknown";
}

function normalizeUrl(value: string | null | undefined): URL | null {
  const text = value?.trim();
  if (!text) return null;
  try {
    return new URL(text.includes("://") ? text : `https://${text}`);
  } catch {
    return null;
  }
}

function normalizedEndpoint(value: string | null | undefined): string | null {
  const url = normalizeUrl(value);
  if (!url) return null;
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

function isExpectedReturnUrl(value: string | null | undefined): boolean {
  const actual = normalizeUrl(value);
  const expected = normalizeUrl(EASY_ERF_R999_RETURN_URL);
  if (!actual || !expected) return false;
  return (
    actual.origin === expected.origin &&
    actual.pathname === expected.pathname &&
    actual.searchParams.get("payment") === "received"
  );
}

export function inspectEasyErfPaymentLink(
  link: PaymentLinkProbe,
  lineItems: readonly LineItemProbe[],
  expectedLivemode: boolean,
  lineItemsComplete = true,
  purpose: "payment_link" | "inactive_price_source" = "payment_link",
): EasyErfPaymentLinkInspection {
  const checkoutUrl = normalizeUrl(link.url);
  const price =
    lineItems.length === 1 && typeof lineItems[0]?.price !== "string" ? lineItems[0]?.price : null;

  const item = lineItems[0];
  // Fixed-price proof must include the settings and computed totals, not just
  // the unit price. Missing required observations fail closed. Optional arrays
  // on LineItem may be absent when empty; PaymentLink optional_items must be
  // explicitly empty/null because an omitted field cannot prove no upsells.
  const fixedTotal =
    link.allow_promotion_codes === false &&
    link.automatic_tax?.enabled === false &&
    Array.isArray(link.shipping_options) &&
    link.shipping_options.length === 0 &&
    (link.optional_items === null ||
      (Array.isArray(link.optional_items) && link.optional_items.length === 0)) &&
    (link.managed_payments === null || link.managed_payments?.enabled === false) &&
    (item?.adjustable_quantity === null || item?.adjustable_quantity?.enabled === false) &&
    item?.amount_subtotal === EASY_ERF_R999_AMOUNT_TOTAL &&
    item?.amount_total === EASY_ERF_R999_AMOUNT_TOTAL &&
    item?.amount_tax === 0 &&
    item?.amount_discount === 0 &&
    item?.currency?.toLowerCase() === EASY_ERF_R999_CURRENCY &&
    (item?.taxes === undefined || (Array.isArray(item.taxes) && item.taxes.length === 0)) &&
    (item?.discounts === undefined ||
      (Array.isArray(item.discounts) && item.discounts.length === 0)) &&
    price?.billing_scheme === "per_unit" &&
    price?.custom_unit_amount === null &&
    price?.transform_quantity === null &&
    Boolean(
      price?.currency_options &&
      !Array.isArray(price.currency_options) &&
      Object.entries(price.currency_options).every(
        ([currency, option]) =>
          currency === EASY_ERF_R999_CURRENCY &&
          option?.unit_amount === EASY_ERF_R999_AMOUNT_TOTAL &&
          option?.custom_unit_amount === null,
      ),
    );

  const contractValid =
    lineItemsComplete &&
    fixedTotal &&
    link.active === (purpose === "payment_link") &&
    link.livemode === expectedLivemode &&
    checkoutUrl?.protocol === "https:" &&
    checkoutUrl.hostname === "buy.stripe.com" &&
    lineItems.length === 1 &&
    lineItems[0]?.quantity === 1 &&
    Boolean(price) &&
    price?.unit_amount === EASY_ERF_R999_AMOUNT_TOTAL &&
    price?.currency?.toLowerCase() === EASY_ERF_R999_CURRENCY &&
    price?.type === "one_time";

  const returnUrlValid =
    link.after_completion?.type === "redirect" &&
    isExpectedReturnUrl(link.after_completion.redirect?.url);

  return { contractValid, returnUrlValid };
}

export function inspectEasyErfWebhookEndpoints(
  endpoints: readonly WebhookEndpointProbe[],
  expectedUrl: string,
  expectedLivemode: boolean,
): EasyErfWebhookInspection {
  const expected = normalizedEndpoint(expectedUrl);
  const endpoint = endpoints.find((candidate) => normalizedEndpoint(candidate.url) === expected);
  const enabledEvents = new Set(endpoint?.enabled_events ?? []);
  const requiredEventsPresent =
    enabledEvents.has("*") ||
    EASY_ERF_REQUIRED_WEBHOOK_EVENTS.every((event) => enabledEvents.has(event));

  return {
    endpointFound: Boolean(endpoint),
    enabled: endpoint?.status === "enabled",
    modeMatches: endpoint?.livemode === expectedLivemode,
    requiredEventsPresent,
  };
}

function isEasyErfBusinessUrl(value: string | null | undefined): boolean {
  const url = normalizeUrl(value);
  if (!url) return false;
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  return host === EASY_ERF_LIVE_SITE_HOST;
}

export function inspectEasyErfStripeAccount(
  account: StripeAccountProbe,
): EasyErfStripeAccountInspection {
  const currentlyDue = account.requirements?.currently_due ?? [];
  const pastDue = account.requirements?.past_due ?? [];

  return {
    accountId:
      typeof account.id === "string" && /^acct_[A-Za-z0-9]+$/.test(account.id) ? account.id : null,
    nameStatus:
      account.business_profile?.name == null
        ? "unknown"
        : account.business_profile.name.trim().toLowerCase() === "easy erf"
          ? "pass"
          : "fail",
    businessUrlStatus:
      account.business_profile?.url == null
        ? "unknown"
        : isEasyErfBusinessUrl(account.business_profile.url)
          ? "pass"
          : "fail",
    chargesEnabled: account.charges_enabled === true,
    payoutsEnabled: account.payouts_enabled === true,
    requirementsClear:
      currentlyDue.length === 0 && pastDue.length === 0 && !account.requirements?.disabled_reason,
    detailsSubmitted: account.details_submitted === true,
  };
}

function profileFieldDetail(field: string, status: EasyErfLaunchCheckStatus | undefined): string {
  if (status === "pass") return `${field} was supplied and matches Easy Erf.`;
  if (status === "fail") return `${field} was supplied but is invalid or does not match Easy Erf.`;
  return `${field} is absent or unavailable from this account probe. It remains UNKNOWN and blocking; do not infer a settings mismatch.`;
}

function check(
  id: string,
  label: string,
  status: EasyErfLaunchCheckStatus,
  detail: string,
  options: { blocking?: boolean; inspectable?: boolean } = {},
): EasyErfLaunchCheck {
  return {
    id,
    label,
    status,
    detail,
    blocking: options.blocking ?? true,
    inspectable: options.inspectable ?? true,
  };
}

export function buildEasyErfR999LaunchReadiness(input: {
  environment: EasyErfLaunchEnvironment;
  paymentLink: EasyErfPaymentLinkInspection | null;
  webhook: EasyErfWebhookInspection | null;
  account: EasyErfStripeAccountInspection | null;
}): EasyErfLaunchReadiness {
  const { environment, paymentLink, webhook, account } = input;
  const expectedKeyMode =
    environment.checkoutMode === "live"
      ? "live"
      : environment.checkoutMode === "test"
        ? "test"
        : null;

  const checks: EasyErfLaunchCheck[] = [
    check(
      "checkout-mode",
      "Checkout runtime mode",
      environment.checkoutMode === "live" ? "pass" : "fail",
      environment.checkoutMode === "live"
        ? "Runtime is configured for LIVE verification."
        : environment.checkoutMode === "test"
          ? "Runtime remains in TEST mode."
          : "Checkout mode is invalid.",
    ),
    check(
      "live-disarmed",
      "Live arming gate",
      environment.liveArmed ? "fail" : "pass",
      environment.liveArmed
        ? "The live arming flag is ON. Keep it OFF until all launch evidence is complete."
        : "The live arming flag is OFF, so this preflight cannot intentionally open live checkout.",
    ),
    check(
      "stripe-key-mode",
      "Stripe secret-key mode",
      expectedKeyMode && environment.stripeKeyMode === expectedKeyMode ? "pass" : "fail",
      !environment.stripeKeyConfigured
        ? "No Stripe secret key is configured."
        : environment.stripeKeyMode === "unknown"
          ? "The configured Stripe key mode cannot be classified safely."
          : expectedKeyMode && environment.stripeKeyMode === expectedKeyMode
            ? `The configured Stripe key matches ${expectedKeyMode.toUpperCase()} mode.`
            : `The configured Stripe key is ${environment.stripeKeyMode.toUpperCase()} while checkout mode is ${environment.checkoutMode.toUpperCase()}.`,
    ),
    check(
      "accepted-payment-link",
      paymentLink?.inactivePriceSource
        ? "R999 price for hosted checkout"
        : "Accepted R999 Payment Link",
      environment.acceptedPaymentLinkCount > 0 && paymentLink?.contractValid === true
        ? "pass"
        : "fail",
      paymentLink?.inactivePriceSource
        ? paymentLink.contractValid
          ? "The shared link is inactive. Hosted checkout uses the fixed R999 price. This check does not open payment."
          : "Keep the shared link inactive and verify the checkout access setting, return page and R999 price."
        : paymentLink?.contractValid
          ? `${environment.acceptedPaymentLinkCount} accepted Payment Link ID${environment.acceptedPaymentLinkCount === 1 ? " is" : "s are"} configured; a link matches a fixed one-time R999 ZAR total without tax, discounts, shipping, upsells or adjustable amounts in the expected mode.`
          : environment.acceptedPaymentLinkCount === 0
            ? "No accepted R999 Payment Link ID is configured."
            : environment.checkoutMode === "live"
              ? "The fixed price could not be verified. Keep the shared link inactive."
              : "The configured Payment Link could not be verified as active with a fixed R999 ZAR total, no total-changing options, and the expected mode. Missing observations also block checkout.",
    ),
    check(
      "payment-return-url",
      "Post-payment return URL",
      paymentLink?.returnUrlValid === true ? "pass" : "fail",
      paymentLink?.returnUrlValid
        ? "Stripe returns paid customers to the Easy Erf reports page."
        : "The Payment Link return URL does not match the Easy Erf paid-order return path.",
    ),
    check(
      "webhook-secret-present",
      "Webhook signing secret present",
      environment.webhookSecretConfigured ? "pass" : "fail",
      environment.webhookSecretConfigured
        ? "A webhook signing secret is configured. Its value is never returned by this preflight."
        : "No webhook signing secret is configured.",
    ),
    check(
      "webhook-endpoint",
      "Stripe webhook endpoint",
      webhook?.endpointFound &&
        webhook.enabled &&
        webhook.modeMatches &&
        webhook.requiredEventsPresent
        ? "pass"
        : "fail",
      webhook?.endpointFound &&
        webhook.enabled &&
        webhook.modeMatches &&
        webhook.requiredEventsPresent
        ? "The expected Easy Erf webhook is enabled in the correct mode with both required Checkout events."
        : "The expected webhook is missing, disabled, in the wrong mode, or missing a required Checkout event.",
    ),
    check(
      "stripe-account-capability",
      "Stripe account capability",
      account?.chargesEnabled &&
        account.payoutsEnabled &&
        account.requirementsClear &&
        account.detailsSubmitted
        ? "pass"
        : "fail",
      account?.chargesEnabled &&
        account.payoutsEnabled &&
        account.requirementsClear &&
        account.detailsSubmitted
        ? "Stripe reports charging and payouts enabled with no current or past-due account requirements."
        : "The Stripe account is not fully enabled or has unresolved requirements.",
    ),
    check(
      "stripe-account-identity",
      "Observed Stripe account",
      account?.accountId ? "pass" : "unknown",
      account?.accountId
        ? `Observed account: ${account.accountId}. Configured key mode: ${environment.stripeKeyMode.toUpperCase()}. This identifies the account returned by this probe, not launch approval.`
        : "The Stripe account ID is unavailable from this probe. Account binding remains unverified.",
    ),
    check(
      "stripe-business-name",
      "Stripe business name",
      account?.nameStatus ?? "unknown",
      profileFieldDetail("business_profile.name", account?.nameStatus),
    ),
    check(
      "stripe-business-url",
      "Stripe business website",
      account?.businessUrlStatus ?? "unknown",
      profileFieldDetail("business_profile.url", account?.businessUrlStatus),
    ),
    check(
      "stripe-business-profile",
      "Easy Erf Stripe business profile",
      account?.nameStatus === "fail" || account?.businessUrlStatus === "fail"
        ? "fail"
        : account?.nameStatus === "pass" && account?.businessUrlStatus === "pass"
          ? "pass"
          : "unknown",
      account?.nameStatus === "fail" || account?.businessUrlStatus === "fail"
        ? "At least one supplied Stripe profile field does not match Easy Erf. See the per-field results; unavailable fields remain unverified."
        : account?.nameStatus === "pass" && account?.businessUrlStatus === "pass"
          ? "The explicit Stripe business name and website identify Easy Erf."
          : "Stripe profile information is unavailable or incomplete. This does not establish incorrect settings; launch remains blocked.",
    ),
    check(
      "webhook-signature-match",
      "Webhook signing-secret match",
      "unknown",
      "Check the signed notification receipt for the current endpoint separately. This page can only verify configuration.",
      { inspectable: false },
    ),
  ];

  const inspectablePreflightPassed = checks.every(
    (item) => !item.blocking || !item.inspectable || item.status === "pass",
  );
  const readyForControlledSignatureTest =
    environment.checkoutMode === "live" && !environment.liveArmed && inspectablePreflightPassed;
  const liveCheckoutGateOpen =
    environment.checkoutMode === "live" &&
    environment.liveArmed &&
    environment.stripeKeyMode === "live" &&
    paymentLink?.contractValid === true;

  let state: EasyErfLaunchState;
  if (environment.checkoutMode === "invalid") state = "invalid_configuration";
  else if (environment.checkoutMode === "test") state = "test_mode";
  else if (environment.liveArmed) {
    state = inspectablePreflightPassed ? "live_armed_preflight_passed" : "live_armed_blocked";
  } else {
    state = inspectablePreflightPassed ? "live_disarmed_preflight_passed" : "live_disarmed_blocked";
  }

  return {
    state,
    checkoutMode: environment.checkoutMode,
    liveArmed: environment.liveArmed,
    liveCheckoutGateOpen,
    inspectablePreflightPassed,
    readyForControlledSignatureTest,
    signatureSecretMatch: "not_verified",
    checks,
  };
}
