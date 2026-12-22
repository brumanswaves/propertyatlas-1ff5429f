import { createClient } from "npm:@supabase/supabase-js@2.108.0";
import Stripe from "npm:stripe@22.6.0";
import {
  readPilot,
  withinPilot,
  hostedOffer,
  publicHostedOffer,
} from "../_shared/easyErfR999Pilot.ts";

import {
  checkoutParcelNumbers,
  parseAcceptedPaymentLinkIds,
  parseCanonicalParcelId,
  parseStandaloneErfNumber,
  validateEasyErfCheckoutSession,
  type EasyErfStripeOrderInput,
} from "../_shared/easyErfStripePaymentContract.ts";

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (request: Request) => Promise<Response>): unknown;
};

const FUNCTION_NAME = "easy-erf-stripe-webhook";
const SUPPORTED_EVENT_TYPES = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
]);

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function log(stage: string, requestId: string, extra: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ fn: FUNCTION_NAME, stage, requestId, ...extra }));
}

function requiredEnv(name: string): string | null {
  const value = Deno.env.get(name)?.trim();
  return value || null;
}

function looksLikeUuid(value: string | null): value is string {
  return Boolean(
    value &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value),
  );
}

function createAdminClient(supabaseUrl: string, serviceRoleKey: string) {
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

type AdminClient = ReturnType<typeof createAdminClient>;

type HumanReviewRequestRow = {
  id: string;
  user_id: string | null;
  parcel_id: string | null;
  property_reference_hint: string | null;
};

type AccountMatch = {
  userId: string | null;
  parcelId: string | null;
};

function savedPropertyFilters(erfNumber: string): Array<Record<string, string | number>> {
  const numeric = Number(erfNumber);
  const filters: Array<Record<string, string | number>> = [{ erfNumber }, { erf: erfNumber }];
  if (Number.isSafeInteger(numeric)) {
    filters.push({ erfNumber: numeric }, { erf: numeric });
  }
  return filters;
}

async function resolveHumanReviewRequest(
  admin: AdminClient,
  clientReferenceId: string | null,
  requestId: string,
): Promise<HumanReviewRequestRow | null | "unavailable"> {
  if (!looksLikeUuid(clientReferenceId)) return null;

  const { data, error } = await admin
    .from("human_review_requests")
    .select("id,user_id,parcel_id,property_reference_hint")
    .eq("id", clientReferenceId)
    .maybeSingle();

  if (error) {
    log("human_review_request_lookup_failed", requestId, { errorCode: error.code ?? null });
    return "unavailable";
  }

  return data && typeof data.id === "string" ? (data as HumanReviewRequestRow) : null;
}

async function resolveUniqueSavedParcelByErfNumber(
  admin: AdminClient,
  userId: string,
  erfNumber: string,
  requestId: string,
): Promise<string | null> {
  const parcelIds = new Set<string>();

  for (const userDataFilter of savedPropertyFilters(erfNumber)) {
    const { data: savedProperties, error: savedPropertiesError } = await admin
      .from("saved_properties")
      .select("parcel_id")
      .eq("user_id", userId)
      .contains("user_data", userDataFilter)
      .limit(2);

    if (savedPropertiesError) {
      log("saved_property_erf_match_failed", requestId, {
        errorCode: savedPropertiesError.code ?? null,
      });
      return null;
    }

    for (const savedProperty of savedProperties ?? []) {
      if (typeof savedProperty?.parcel_id === "string" && savedProperty.parcel_id.trim()) {
        parcelIds.add(savedProperty.parcel_id);
      }
    }
  }

  if (parcelIds.size === 1) {
    const [parcelId] = parcelIds;
    log("saved_property_erf_matched", requestId, { erfNumber, parcelId });
    return parcelId;
  }

  log(
    parcelIds.size > 1 ? "saved_property_erf_ambiguous" : "saved_property_erf_unresolved",
    requestId,
    { erfNumber, matchCount: parcelIds.size },
  );
  return null;
}

async function resolveAccountMatch(
  admin: AdminClient,
  order: EasyErfStripeOrderInput,
  reviewRequest: HumanReviewRequestRow | null,
  propertyReference: string,
  requestId: string,
): Promise<AccountMatch> {
  let userId = reviewRequest?.user_id ?? null;

  if (userId) {
    log("human_review_owner_resolved", requestId, { reviewRequestId: reviewRequest?.id });
  } else {
    const { data: profiles, error: profileError } = await admin
      .from("profiles")
      .select("id,email")
      .eq("email", order.customerEmail)
      .limit(2);

    if (profileError) {
      log("profile_match_failed", requestId, { errorCode: profileError.code ?? null });
      return {
        userId: null,
        parcelId: reviewRequest?.parcel_id ?? parseCanonicalParcelId(propertyReference),
      };
    }

    if (!profiles || profiles.length !== 1 || typeof profiles[0]?.id !== "string") {
      log("profile_match_unresolved", requestId, { matchCount: profiles?.length ?? 0 });
      return {
        userId: null,
        parcelId: reviewRequest?.parcel_id ?? parseCanonicalParcelId(propertyReference),
      };
    }

    userId = profiles[0].id;
  }

  let parcelId = reviewRequest?.parcel_id ?? parseCanonicalParcelId(propertyReference);

  // Legacy compatibility: before controlled Human Review briefs existed,
  // client_reference_id could be a saved_properties row UUID.
  if (!reviewRequest && looksLikeUuid(order.clientReferenceId)) {
    const { data: savedProperty, error: savedPropertyError } = await admin
      .from("saved_properties")
      .select("parcel_id")
      .eq("id", order.clientReferenceId)
      .eq("user_id", userId)
      .maybeSingle();

    if (savedPropertyError) {
      log("saved_property_match_failed", requestId, {
        errorCode: savedPropertyError.code ?? null,
      });
    } else if (savedProperty && typeof savedProperty.parcel_id === "string") {
      parcelId = savedProperty.parcel_id;
    }
  }

  if (!parcelId) {
    const erfNumber = parseStandaloneErfNumber(propertyReference);
    if (erfNumber) {
      parcelId = await resolveUniqueSavedParcelByErfNumber(admin, userId, erfNumber, requestId);
    }
  }

  return { userId, parcelId };
}

Deno.serve(async (request: Request) => {
  const requestId = request.headers.get("x-request-id")?.trim() || crypto.randomUUID();

  if (request.method !== "POST") {
    return json({ received: false, error: "Method not allowed.", requestId }, 405);
  }

  const stripeSecretKey = requiredEnv("STRIPE_SECRET_KEY");
  const webhookSecret = requiredEnv("STRIPE_WEBHOOK_SECRET");
  const supabaseUrl = requiredEnv("SUPABASE_URL");
  const serviceRoleKey = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
  const acceptedPaymentLinkIds = parseAcceptedPaymentLinkIds(
    Deno.env.get("EASY_ERF_R999_PAYMENT_LINK_IDS"),
  );

  if (
    !stripeSecretKey ||
    !webhookSecret ||
    !supabaseUrl ||
    !serviceRoleKey ||
    acceptedPaymentLinkIds.size === 0
  ) {
    log("configuration_missing", requestId, {
      hasStripeKey: Boolean(stripeSecretKey),
      hasWebhookSecret: Boolean(webhookSecret),
      hasSupabaseUrl: Boolean(supabaseUrl),
      hasServiceRoleKey: Boolean(serviceRoleKey),
      acceptedPaymentLinkCount: acceptedPaymentLinkIds.size,
    });
    return json(
      { received: false, error: "Easy Erf payment fulfillment is not configured.", requestId },
      503,
    );
  }

  const signature = request.headers.get("stripe-signature")?.trim();
  if (!signature) {
    log("signature_rejected", requestId, { reason: "missing_header" });
    return json({ received: false, error: "Stripe signature is required.", requestId }, 400);
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return json({ received: false, error: "Request body could not be read.", requestId }, 400);
  }

  const stripe = new Stripe(stripeSecretKey);
  const cryptoProvider = Stripe.createSubtleCryptoProvider();

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      rawBody,
      signature,
      webhookSecret,
      undefined,
      cryptoProvider,
    );
  } catch (error) {
    log("signature_rejected", requestId, {
      errorClass: error instanceof Error ? error.name : "UnknownError",
    });
    return json({ received: false, error: "Stripe signature was invalid.", requestId }, 400);
  }

  if (!SUPPORTED_EVENT_TYPES.has(event.type)) {
    log("event_ignored", requestId, { eventId: event.id, eventType: event.type });
    return json({ received: true, recorded: false, reason: "event_not_used", requestId });
  }

  const session = event.data.object as Stripe.Checkout.Session;
  // Hosted sessions have no Payment Link. Only our signed offer can enter
  // this path. The DB then locks and verifies the exact pre-bound session.
  const publicSale = session.metadata?.offer === publicHostedOffer;
  if (publicSale || session.metadata?.offer === hostedOffer) {
    if (session.payment_status !== "paid") {
      return json({ received: true, recorded: false, reason: "payment_not_settled", requestId });
    }
    const pilot = publicSale
      ? null
      : readPilot(requiredEnv("EASY_ERF_R999_PILOT"), acceptedPaymentLinkIds);
    const numbers = pilot && checkoutParcelNumbers(pilot.parcelId);
    const email = (session.customer_details?.email || session.customer_email || "")
      .trim()
      .toLowerCase();
    const intent =
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : session.payment_intent?.id;
    if (
      !looksLikeUuid(session.client_reference_id) ||
      !/^price_[A-Za-z0-9]+$/.test(session.metadata?.price ?? "") ||
      (!publicSale &&
        (!pilot ||
          !numbers ||
          session.client_reference_id !== pilot.requestId ||
          session.metadata?.price !== pilot.priceId ||
          !withinPilot(pilot, session.created * 1000))) ||
      !email ||
      !intent ||
      session.object !== "checkout.session" ||
      session.mode !== "payment" ||
      session.status !== "complete" ||
      session.payment_link !== null ||
      !/^cs_live_[A-Za-z0-9]+$/.test(session.id) ||
      event.livemode !== true ||
      session.livemode !== true ||
      session.amount_total !== 99900 ||
      session.amount_subtotal !== 99900 ||
      session.currency !== "zar" ||
      session.total_details?.amount_discount !== 0 ||
      session.total_details.amount_tax !== 0 ||
      (session.total_details.amount_shipping ?? 0) !== 0 ||
      session.currency_conversion != null ||
      session.presentment_details != null ||
      session.adaptive_pricing?.enabled === true
    ) {
      log("hosted_payment_needs_reconciliation", requestId, { eventId: event.id });
      return json(
        { received: false, recorded: false, error: "Payment needs review.", requestId },
        409,
      );
    }
    const admin = createAdminClient(supabaseUrl, serviceRoleKey);
    // Delayed confirmations must still settle after new sales are disabled.
    // Use only the server's saved binding for ownership, never the payer email.
    let binding =
      pilot && numbers
        ? {
            ownerId: pilot.ownerId,
            parcelId: pilot.parcelId,
            linkId: pilot.linkId,
            reference:
              "Erf " + numbers.erf + " · Portion " + pilot.portion + " · " + pilot.parcelId,
          }
        : null;
    if (publicSale) {
      const { data: row, error: lookupError } = await admin
        .from("human_review_requests")
        .select(
          "id,user_id,parcel_id,property_reference_hint,stripe_checkout_session_id,stripe_checkout_price_id,public_checkout_link_id",
        )
        .eq("id", session.client_reference_id)
        .maybeSingle();
      if (lookupError) return json({ received: false, recorded: false, requestId }, 503);
      if (
        row &&
        row.id === session.client_reference_id &&
        row.stripe_checkout_session_id === session.id &&
        row.stripe_checkout_price_id === session.metadata?.price &&
        acceptedPaymentLinkIds.has(row.public_checkout_link_id) &&
        looksLikeUuid(row.user_id) &&
        typeof row.parcel_id === "string" &&
        checkoutParcelNumbers(row.parcel_id) &&
        row.property_reference_hint
      ) {
        binding = {
          ownerId: row.user_id,
          parcelId: row.parcel_id,
          reference: row.property_reference_hint,
          linkId: row.public_checkout_link_id,
        };
      }
    }
    if (!binding)
      return json(
        { received: false, recorded: false, error: "Payment needs review.", requestId },
        409,
      );
    const { data: orderId, error } = await admin.rpc("record_easy_erf_hosted_payment", {
      p_request_id: session.client_reference_id,
      p_session_id: session.id,
      p_price_id: session.metadata?.price,
      p_reference: binding.reference,
      p_catalog_link_id: binding.linkId,
      p_event_id: event.id,
      p_intent_id: intent,
      p_customer_id:
        typeof session.customer === "string" ? session.customer : (session.customer?.id ?? null),
      p_email: email,
      p_name: session.customer_details?.name ?? null,
      p_amount: session.amount_total,
      p_currency: session.currency,
      p_user_id: binding.ownerId,
      p_parcel_id: binding.parcelId,
    });
    if (error || typeof orderId !== "string") {
      log("hosted_binding_failed", requestId, { eventId: event.id });
      return json(
        { received: false, recorded: false, error: "Could not match this payment.", requestId },
        503,
      );
    }
    return json({ received: true, recorded: true, orderId, requestId });
  }

  const validation = validateEasyErfCheckoutSession(event.data.object, acceptedPaymentLinkIds);

  if (!validation.ok) {
    log("checkout_rejected", requestId, {
      eventId: event.id,
      eventType: event.type,
      code: validation.code,
    });
    return json(
      {
        received: false,
        recorded: false,
        code: validation.code,
        error: validation.error,
        requestId,
      },
      400,
    );
  }

  if (validation.disposition === "ignore") {
    log("checkout_ignored", requestId, {
      eventId: event.id,
      eventType: event.type,
      reason: validation.reason,
    });
    return json({ received: true, recorded: false, reason: validation.reason, requestId });
  }

  // Never attach a LIVE payment from a copied legacy link via an email or erf number.
  if (
    event.livemode ||
    validation.order.livemode ||
    requiredEnv("EASY_ERF_R999_CHECKOUT_MODE")?.toLowerCase() === "live"
  ) {
    log("unexpected_link_payment", requestId, { eventId: event.id });
    return json(
      { received: false, recorded: false, error: "Payment needs review.", requestId },
      409,
    );
  }

  const order = validation.order;
  const admin = createAdminClient(supabaseUrl, serviceRoleKey);
  const reviewRequest = await resolveHumanReviewRequest(admin, order.clientReferenceId, requestId);
  // Only a successful, empty lookup can fall back to a legacy checkout.
  // A transient read failure must not attach payment via the payer's email.
  if (reviewRequest === "unavailable") {
    return json(
      {
        received: false,
        recorded: false,
        error: "Could not check the investigation request.",
        requestId,
      },
      503,
    );
  }
  if (
    reviewRequest &&
    (!reviewRequest.user_id ||
      !reviewRequest.parcel_id ||
      reviewRequest.id.toLowerCase() !== order.clientReferenceId?.toLowerCase())
  ) {
    return json(
      {
        received: false,
        recorded: false,
        error: "Investigation account or property unavailable.",
        requestId,
      },
      409,
    );
  }
  const propertyReference =
    reviewRequest?.property_reference_hint?.trim() || order.propertyReference?.trim() || null;

  if (!propertyReference) {
    log("property_reference_missing", requestId, {
      eventId: event.id,
      clientReferenceId: order.clientReferenceId,
    });
    return json(
      {
        received: false,
        recorded: false,
        code: "PROPERTY_REFERENCE_MISSING",
        error: "Paid Easy Erf checkout did not resolve a property reference.",
        requestId,
      },
      400,
    );
  }

  const accountMatch = await resolveAccountMatch(
    admin,
    order,
    reviewRequest,
    propertyReference,
    requestId,
  );

  if (
    reviewRequest?.property_reference_hint &&
    order.propertyReference &&
    reviewRequest.property_reference_hint.trim().toLowerCase() !==
      order.propertyReference.trim().toLowerCase()
  ) {
    log("property_reference_hint_differs", requestId, {
      reviewRequestId: reviewRequest.id,
      checkoutSessionId: order.checkoutSessionId,
    });
  }

  const { data: orderId, error: recordError } = await admin.rpc("record_easy_erf_stripe_payment", {
    p_provider_order_ref: order.checkoutSessionId,
    p_event_id: event.id,
    p_payment_link_id: order.paymentLinkId,
    p_payment_intent_id: order.paymentIntentId,
    p_customer_id: order.customerId,
    p_client_reference_id: order.clientReferenceId,
    p_customer_email: order.customerEmail,
    p_customer_name: order.customerName,
    p_property_reference: propertyReference,
    p_investigation_request: order.investigationRequest,
    p_currency: order.currency,
    p_amount_total: order.amountTotal,
    p_livemode: order.livemode,
    p_matched_user_id: accountMatch.userId,
    p_matched_parcel_id: accountMatch.parcelId,
  });

  if (recordError || typeof orderId !== "string") {
    log("order_record_failed", requestId, {
      eventId: event.id,
      eventType: event.type,
      errorCode: recordError?.code ?? null,
    });
    return json(
      { received: false, recorded: false, error: "Payment was not recorded.", requestId },
      500,
    );
  }

  if (reviewRequest) {
    const { error: attachError } = await admin.rpc("attach_easy_erf_human_review_request", {
      p_report_order_id: orderId,
      p_review_request_id: reviewRequest.id,
    });

    if (attachError) {
      log("human_review_request_attach_failed", requestId, {
        orderId,
        reviewRequestId: reviewRequest.id,
        errorCode: attachError.code ?? null,
      });
      return json(
        {
          received: false,
          recorded: true,
          error: "Payment recorded but Human Review brief was not attached.",
          requestId,
        },
        500,
      );
    }
  }

  log("order_recorded", requestId, {
    eventId: event.id,
    eventType: event.type,
    orderId,
    checkoutSessionId: order.checkoutSessionId,
    livemode: order.livemode,
    matchedUser: Boolean(accountMatch.userId),
    matchedParcel: Boolean(accountMatch.parcelId),
    controlledReviewBrief: Boolean(reviewRequest),
  });

  return json({ received: true, recorded: true, orderId, requestId });
});
