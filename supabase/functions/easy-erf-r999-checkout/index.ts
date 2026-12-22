import { createClient } from "npm:@supabase/supabase-js@2.108.0";
import Stripe from "npm:stripe@22.6.0";

import { validateHumanReviewCheckoutRequest } from "../_shared/easyErfHumanReviewContract.ts";
import {
  readPilot,
  publicCatalog,
  publicHostedOffer,
  withinPilot,
  matchesPilotPrice,
  hostedOffer,
} from "../_shared/easyErfR999Pilot.ts";
import {
  EASY_ERF_R999_RETURN_URL,
  classifyEasyErfStripeKey,
  inspectEasyErfPaymentLink,
} from "../_shared/easyErfR999LaunchReadiness.ts";
import {
  checkoutParcelNumbers,
  isConfirmedParcelId,
  isLiveHostedCheckoutUrl,
  parseAcceptedPaymentLinkIds,
} from "../_shared/easyErfStripePaymentContract.ts";

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (request: Request) => Promise<Response>): unknown;
};

type CheckoutMode = "test" | "live";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function resolveCheckoutMode(): CheckoutMode | null {
  const configured = Deno.env.get("EASY_ERF_R999_CHECKOUT_MODE")?.trim().toLowerCase();
  if (!configured || configured === "test") return "test";
  if (configured === "live") return "live";
  return null;
}

function liveCheckoutIsArmed() {
  return Deno.env.get("EASY_ERF_R999_LIVE_ENABLED")?.trim().toLowerCase() === "true";
}

function bearerToken(request: Request): string | null {
  const authorization = request.headers.get("authorization")?.trim() ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  const token = match?.[1]?.trim();
  return token || null;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ ok: false, error: "Method not allowed." }, 405);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Choose a Human Review focus before checkout." }, 400);
  }

  const checkoutMode = resolveCheckoutMode();
  const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY")?.trim();
  const acceptedIds = parseAcceptedPaymentLinkIds(Deno.env.get("EASY_ERF_R999_PAYMENT_LINK_IDS"));
  const privateConfig = Deno.env.get("EASY_ERF_R999_PILOT");
  const publicPrice = Deno.env.get("EASY_ERF_R999_PUBLIC_PRICE_ID");
  const publicSale =
    checkoutMode === "live" &&
    liveCheckoutIsArmed() &&
    classifyEasyErfStripeKey(stripeSecretKey) === "live" &&
    Deno.env.get("STRIPE_WEBHOOK_SECRET")?.trim()
      ? publicCatalog(publicPrice, privateConfig, acceptedIds)
      : null;
  // An availability request can never be upgraded into a purchase by including
  // brief fields. Keep it separate from scope acknowledgement and all writes.
  let inquiry: { parcelId: string; publicSale: boolean } | null = null;
  if (body !== null && typeof body === "object" && "action" in body) {
    if (body.action === "public_status" && Object.keys(body).length === 1) {
      return json({ ok: true, available: Boolean(publicSale) });
    }
    if (
      (body.action !== "pilot_availability" && body.action !== "public_availability") ||
      !("parcelId" in body) ||
      Object.keys(body).length !== 2 ||
      !isConfirmedParcelId(body.parcelId)
    ) {
      return json({ ok: false, error: "Invalid availability request." }, 400);
    }
    inquiry = { parcelId: body.parcelId, publicSale: body.action === "public_availability" };
  }
  const validation = inquiry
    ? { ok: true as const, request: inquiry }
    : validateHumanReviewCheckoutRequest(body);
  if (!validation.ok) return json({ ok: false, error: validation.error }, 400);

  const brief = validation.request;
  if (!isConfirmedParcelId(brief.parcelId)) {
    return json(
      {
        ok: false,
        error:
          "Confirm the exact property on the Easy Erf map before starting Human Review checkout.",
      },
      400,
    );
  }
  const confirmedParcelId = brief.parcelId.trim();

  const closed = () =>
    inquiry
      ? json({ ok: true, available: false })
      : json({ ok: false, error: "This checkout is closed. No payment was started." }, 403);
  if (inquiry && (checkoutMode !== "live" || !liveCheckoutIsArmed())) return closed();
  if (!checkoutMode) {
    return json({ ok: false, error: "Human Review checkout mode is invalid." }, 503);
  }
  if (checkoutMode === "live" && !liveCheckoutIsArmed()) {
    return json({ ok: false, error: "Live Human Review checkout is not enabled." }, 503);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")?.trim();
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")?.trim();
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim();
  if (!stripeSecretKey || !supabaseUrl || !anonKey || !serviceRoleKey || acceptedIds.size === 0) {
    return json({ ok: false, error: "Human Review checkout is not configured." }, 503);
  }

  const pilot =
    checkoutMode === "live" && !publicPrice ? readPilot(privateConfig, acceptedIds) : null;
  const catalog = publicSale ?? pilot;
  if (publicPrice && !publicSale) return closed();
  if (inquiry && inquiry.publicSale !== Boolean(publicSale)) return closed();
  if (checkoutMode === "live" && (!catalog || (pilot && !withinPilot(pilot, Date.now()))))
    return closed();

  const token = bearerToken(request);
  if (!token) {
    return json({ ok: false, error: "Sign in before starting Human Review checkout." }, 401);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  const user = userData.user;
  if (userError || !user) {
    return json({ ok: false, error: "Sign in before starting Human Review checkout." }, 401);
  }

  if (publicSale && (!user.email?.trim() || !user.email_confirmed_at)) {
    return json(
      {
        ok: false,
        code: "EMAIL_UNCONFIRMED",
        error: "Confirm your email address before ordering.",
      },
      403,
    );
  }
  if (
    pilot &&
    (pilot.ownerId !== user.id ||
      pilot.parcelId !== confirmedParcelId ||
      !user.email?.trim() ||
      !user.email_confirmed_at)
  ) {
    return closed();
  }

  // Read only the selected map identity, as the customer. Never infer a match
  // from an erf number, email, free text or another customer's saved file.
  const customer = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: "Bearer " + token } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: saved, error: readError } = await customer
    .from("saved_properties")
    .select(
      "user_id,parcel_id,identity:user_data->normalizedParcel->>id,lpi:user_data->normalizedParcel->>lpi,parcelKey:user_data->normalizedParcel->>parcelKey,source:user_data->normalizedParcel->>source,erf:user_data->normalizedParcel->>erfNumber,portion:user_data->normalizedParcel->>portion",
    )
    .eq("user_id", user.id)
    .eq("parcel_id", confirmedParcelId)
    .maybeSingle();
  if (readError) {
    return json(
      {
        ok: false,
        error: "We could not check your saved plot. No payment was started. Try again shortly.",
      },
      503,
    );
  }
  const numbers = checkoutParcelNumbers(confirmedParcelId);
  const key = numbers?.portion === null ? saved?.parcelKey : saved?.lpi;
  if (
    !saved ||
    !numbers ||
    saved.user_id !== user.id ||
    saved.parcel_id !== confirmedParcelId ||
    typeof key !== "string" ||
    key.trim().toLowerCase() !== confirmedParcelId.split(":")[2].toLowerCase() ||
    saved.identity !== confirmedParcelId ||
    saved.source !== "csg" ||
    !/^\d+$/.test(saved.erf ?? "") ||
    Number(saved.erf) !== numbers.erf ||
    !/^\d{1,5}$/.test(saved.portion ?? "") ||
    (numbers.portion !== null && Number(saved.portion) !== numbers.portion)
  ) {
    return json(
      {
        ok: false,
        code: "PLOT_NOT_CONFIRMED",
        error:
          "Open this plot on the map while signed in, check the erf and portion, then save it before paying.",
      },
      409,
    );
  }
  const propertyReference =
    "Erf " + numbers.erf + " · Portion " + Number(saved.portion) + " · " + confirmedParcelId;

  if (publicSale && inquiry) {
    return json({
      ok: true,
      available: true,
      ownerId: user.id,
      parcelId: confirmedParcelId,
      property: propertyReference,
    });
  }
  if (pilot) {
    if (Number(saved.portion) !== pilot.portion) return closed();
    const { data: used, error: lookupFailed } = await admin
      .from("human_review_requests")
      .select("id")
      .eq("id", pilot.requestId)
      .maybeSingle();
    if (lookupFailed || used || !withinPilot(pilot, Date.now())) return closed();
    if (inquiry) {
      return json({
        ok: true,
        available: true,
        ownerId: user.id,
        parcelId: confirmedParcelId,
        property: "Erf " + numbers.erf + " · Portion " + pilot.portion,
        remainingMs: pilot.closesAtMs - Date.now(),
      });
    }
  }
  if (inquiry || !("focus" in brief)) return closed();

  const expectedLivemode = checkoutMode === "live";
  const stripe = new Stripe(stripeSecretKey);
  let verifiedUrl: URL | null = null;

  for (const paymentLinkId of acceptedIds) {
    try {
      const link = await stripe.paymentLinks.retrieve(paymentLinkId, {
        expand: ["optional_items"],
      });
      if (
        link.active !== (checkoutMode === "test") ||
        link.livemode !== expectedLivemode ||
        typeof link.url !== "string"
      )
        continue;

      const lineItems = await stripe.paymentLinks.listLineItems(paymentLinkId, {
        limit: 10,
        expand: ["data.price.currency_options"],
      });
      if (
        !inspectEasyErfPaymentLink(
          link,
          lineItems.data,
          expectedLivemode,
          lineItems.has_more === false,
          catalog ? "inactive_price_source" : "payment_link",
        ).contractValid
      )
        continue;

      if (
        catalog &&
        !matchesPilotPrice(catalog, link, lineItems.data[0]?.price, EASY_ERF_R999_RETURN_URL)
      )
        continue;

      const candidate = new URL(link.url);
      if (
        candidate.username ||
        candidate.password ||
        candidate.port ||
        candidate.search ||
        candidate.hash
      )
        continue;
      if (candidate.protocol !== "https:" || candidate.hostname !== "buy.stripe.com") continue;
      verifiedUrl = candidate;
      break;
    } catch {
      continue;
    }
  }

  if (!verifiedUrl) {
    return json(
      {
        ok: false,
        error: `Verified ${checkoutMode.toUpperCase()} Human Review checkout is unavailable.`,
      },
      503,
    );
  }

  if (pilot && !withinPilot(pilot, Date.now())) return closed();
  // The database allocates a fresh UUID for each public order and serializes
  // contenders for the same account and parcel before any Stripe session exists.
  const reserve = () =>
    admin
      .from("human_review_requests")
      .insert({
        ...(pilot ? { id: pilot.requestId } : {}),
        ...(publicSale ? { public_checkout_link_id: publicSale.linkId } : {}),
        user_id: user.id,
        parcel_id: confirmedParcelId,
        property_reference_hint: propertyReference,
        focus: brief.focus,
        intended_use: brief.intendedUse,
        context: brief.context,
        source_surface: brief.sourceSurface,
        scope_acknowledged_at: new Date().toISOString(),
        status: "checkout_started",
      })
      .select("id")
      .single();

  let reservation = await reserve();
  if (publicSale && reservation.error?.code === "23505") {
    const conflict = () =>
      json(
        {
          ok: false,
          error:
            "Checkout is already in progress. Finish in the original Stripe tab or try again after 31 minutes. If you paid, check Done-for-You Reports.",
        },
        409,
      );
    const { data: previous, error } = await admin
      .from("human_review_requests")
      .select(
        "id,status,stripe_checkout_session_id,stripe_checkout_price_id,created_at,focus,intended_use,context,property_reference_hint",
      )
      .eq("user_id", user.id)
      .ilike("parcel_id", confirmedParcelId)
      .not("public_checkout_link_id", "is", null)
      .in("status", ["checkout_started", "paid"])
      .maybeSingle();
    if (error || !previous) return conflict();
    if (previous.status === "paid")
      return json(
        {
          ok: false,
          error:
            "You already paid for this investigation. Open Done-for-You Reports to follow its progress.",
        },
        409,
      );
    const oldId = previous.stripe_checkout_session_id;
    if (oldId) {
      try {
        const prior = await stripe.checkout.sessions.retrieve(oldId);
        if (
          prior.id !== oldId ||
          prior.livemode !== true ||
          prior.client_reference_id !== previous.id ||
          prior.metadata?.offer !== publicHostedOffer ||
          prior.metadata.price !== previous.stripe_checkout_price_id ||
          prior.payment_status !== "unpaid"
        )
          return conflict();
        // Reopen only the exact unchanged, previously verified and bound checkout.
        if (
          prior.status === "open" &&
          prior.expires_at > Date.now() / 1000 &&
          previous.property_reference_hint === propertyReference &&
          previous.focus === brief.focus &&
          previous.intended_use === brief.intendedUse &&
          previous.context === brief.context &&
          prior.metadata.price === publicSale.priceId &&
          prior.mode === "payment" &&
          prior.payment_link === null &&
          prior.currency === "zar" &&
          prior.amount_total === 99900 &&
          prior.amount_subtotal === 99900 &&
          prior.success_url === EASY_ERF_R999_RETURN_URL &&
          isLiveHostedCheckoutUrl(prior.url, prior.id)
        ) {
          return json({
            ok: true,
            mode: "live",
            url: prior.url,
            sessionId: prior.id,
            reviewRequestId: previous.id,
          });
        }
        if (prior.status !== "expired") return conflict();
      } catch {
        return conflict();
      }
    } else if (!(Date.parse(previous.created_at) < Date.now() - 35 * 60000)) {
      return conflict();
    }
    const cancel = admin
      .from("human_review_requests")
      .update({ status: "cancelled" })
      .eq("id", previous.id)
      .eq("user_id", user.id)
      .eq("status", "checkout_started");
    const released = await (
      oldId
        ? cancel.eq("stripe_checkout_session_id", oldId)
        : cancel.is("stripe_checkout_session_id", null)
    )
      .select("id")
      .single();
    if (released.error || released.data?.id !== previous.id) return conflict();
    reservation = await reserve();
    if (reservation.error?.code === "23505") return conflict();
  }
  const { data: requestRow, error: requestError } = reservation;
  if (pilot && requestError?.code === "23505") return closed();
  if (
    requestError ||
    typeof requestRow?.id !== "string" ||
    (pilot && requestRow.id !== pilot.requestId)
  ) {
    return json({ ok: false, error: "The Human Review brief could not be prepared." }, 500);
  }

  if (pilot && !withinPilot(pilot, Date.now())) return closed();

  if (catalog) {
    const offer = publicSale ? publicHostedOffer : hostedOffer;
    // A single-use hosted Session is minted only for the winner of the insert.
    // Never send an unbound URL, retry with a different key or reopen the link.
    const failure = () =>
      json(
        {
          ok: false,
          error:
            "Checkout could not be verified. No payment was taken. Contact Easy Erf before retrying.",
        },
        503,
      );
    const expires = Math.floor(Date.now() / 1000) + 31 * 60;
    let created: Stripe.Checkout.Session | null = null;
    try {
      created = await stripe.checkout.sessions.create(
        {
          mode: "payment",
          currency: "zar",
          payment_method_types: ["card"],
          adaptive_pricing: { enabled: false },
          automatic_tax: { enabled: false },
          allow_promotion_codes: false,
          expires_at: expires,
          line_items: [{ price: catalog.priceId, quantity: 1 }],
          client_reference_id: requestRow.id,
          metadata: { offer, price: catalog.priceId },
          success_url: EASY_ERF_R999_RETURN_URL,
          cancel_url: "https://easyerf.co.za/orders",
        },
        { idempotencyKey: "easy-erf-review-" + requestRow.id },
      );

      const session = created;
      if (
        session.object !== "checkout.session" ||
        session.status !== "open" ||
        session.mode !== "payment" ||
        session.livemode !== true ||
        session.payment_link !== null ||
        session.payment_status !== "unpaid" ||
        !isLiveHostedCheckoutUrl(session.url, session.id) ||
        session.client_reference_id !== requestRow.id ||
        session.metadata?.offer !== offer ||
        session.metadata?.price !== catalog.priceId ||
        session.amount_total !== 99900 ||
        session.amount_subtotal !== 99900 ||
        session.currency !== "zar" ||
        session.total_details?.amount_discount !== 0 ||
        session.total_details.amount_tax !== 0 ||
        (session.total_details.amount_shipping ?? 0) !== 0 ||
        session.adaptive_pricing?.enabled !== false ||
        session.automatic_tax?.enabled !== false ||
        session.allow_promotion_codes !== false ||
        session.currency_conversion != null ||
        session.presentment_details != null ||
        session.success_url !== EASY_ERF_R999_RETURN_URL ||
        session.expires_at !== expires ||
        (pilot
          ? !withinPilot(pilot, session.created * 1000) || !withinPilot(pilot, Date.now())
          : !Number.isSafeInteger(session.created) ||
            Math.abs(session.created * 1000 - Date.now()) > 60000)
      ) {
        throw new Error("Invalid Stripe handoff");
      }
      const { data: bound, error } = await admin
        .from("human_review_requests")
        .update({
          stripe_checkout_session_id: session.id,
          stripe_checkout_price_id: catalog.priceId,
        })
        .eq("id", requestRow.id)
        .eq("user_id", user.id)
        .eq("parcel_id", confirmedParcelId)
        .eq("status", "checkout_started")
        .is("stripe_checkout_session_id", null)
        .select("id,stripe_checkout_session_id")
        .single();
      if (
        error ||
        bound?.id !== requestRow.id ||
        bound.stripe_checkout_session_id !== session.id ||
        (pilot && !withinPilot(pilot, Date.now()))
      )
        throw new Error("Could not bind session");
      return json({
        ok: true,
        mode: checkoutMode,
        url: session.url,
        sessionId: session.id,
        reviewRequestId: requestRow.id,
      });
    } catch {
      if (
        created?.status === "open" &&
        created.livemode &&
        created.client_reference_id === requestRow.id &&
        /^cs_live_[A-Za-z0-9]+$/.test(created.id)
      ) {
        try {
          await stripe.checkout.sessions.expire(created.id);
        } catch {
          console.log("hosted_checkout_expiry_needs_reconciliation");
        }
      }
      // A failed handoff never disclosed a URL. Release only an unbound
      // reservation. A lost database response may already have bound it.
      if (publicSale) {
        try {
          await admin
            .from("human_review_requests")
            .update({ status: "cancelled" })
            .eq("id", requestRow.id)
            .eq("user_id", user.id)
            .eq("status", "checkout_started")
            .is("stripe_checkout_session_id", null);
        } catch {
          console.log("unbound_checkout_pending_cleanup");
        }
      }
      return failure();
    }
  }

  if (checkoutMode !== "test") return closed();
  // Stripe carries only this opaque request UUID. The confirmed parcel,
  // property context and Human Review questions stay inside Easy Erf.
  verifiedUrl.searchParams.set("client_reference_id", requestRow.id);
  if (user.email?.trim()) {
    verifiedUrl.searchParams.set("prefilled_email", user.email.trim());
  }

  return json({
    ok: true,
    mode: checkoutMode,
    url: verifiedUrl.toString(),
    reviewRequestId: requestRow.id,
  });
});
