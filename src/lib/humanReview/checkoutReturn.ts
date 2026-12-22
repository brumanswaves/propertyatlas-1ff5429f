import { isConfirmedParcelId } from "../../../supabase/functions/_shared/easyErfStripePaymentContract";

const KEY = "easy-erf:pending-checkout:v1";
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const lifetime = 24 * 60 * 60 * 1000;

type ReturnReference = {
  owner: string;
  request: string;
  parcel: string;
  mode: "test" | "live";
  started: number;
};

export function rememberCheckout(
  owner: string,
  parcel: string,
  mode: "test" | "live",
  request: unknown,
  url: URL,
  sessionId?: unknown,
) {
  const refs = url.searchParams.getAll("client_reference_id");
  const hosted =
    mode === "live" &&
    typeof sessionId === "string" &&
    /^cs_live_[A-Za-z0-9]+$/.test(sessionId) &&
    url.origin === "https://checkout.stripe.com" &&
    !url.username &&
    !url.password &&
    !url.search &&
    url.pathname === "/c/pay/" + sessionId;
  const linked =
    sessionId === undefined &&
    url.origin === "https://buy.stripe.com" &&
    !url.username &&
    !url.password &&
    refs.length === 1 &&
    refs[0] === request;
  if (
    !owner ||
    !isConfirmedParcelId(parcel) ||
    typeof request !== "string" ||
    !uuid.test(request) ||
    (!hosted && !linked)
  ) {
    throw new Error(
      "We could not match this checkout to your investigation. No payment was started.",
    );
  }
  const ref: ReturnReference = { owner, parcel, request, mode, started: Date.now() };
  // A same-tab correlation hint only. Never save the checkout URL, email, brief or credentials.
  try {
    window.sessionStorage.removeItem(KEY);
    window.sessionStorage.setItem(KEY, JSON.stringify(ref));
  } catch {
    throw new Error(
      "This tab cannot remember your order. Allow session storage and try again. No payment was started.",
    );
  }
}

export function readCheckout(owner: string | null): ReturnReference | null {
  if (!owner || typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const ref = JSON.parse(raw);
    const age = Date.now() - ref?.started;
    if (
      ref?.owner === owner &&
      typeof ref.request === "string" &&
      uuid.test(ref.request) &&
      isConfirmedParcelId(ref.parcel) &&
      (ref.mode === "test" || ref.mode === "live") &&
      Number.isSafeInteger(ref.started) &&
      age >= 0 &&
      age < lifetime
    )
      return ref;
    window.sessionStorage.removeItem(KEY);
  } catch {
    // A missing or malformed hint never selects an order.
  }
  return null;
}

export function matchesCheckout(
  ref: ReturnReference,
  order: {
    user_id: string | null;
    parcel_id: string | null;
    review_request_id: string | null;
    price_cents: number;
    payload: unknown;
  },
) {
  const payload = order.payload as Record<string, unknown> | null;
  return (
    order.user_id === ref.owner &&
    order.parcel_id === ref.parcel &&
    order.review_request_id === ref.request &&
    order.price_cents === 99900 &&
    payload?.clientReferenceId === ref.request &&
    payload.orderKind === "easy_erf_investigation" &&
    payload.livemode === (ref.mode === "live") &&
    payload.currency === "zar" &&
    payload.paymentStatus === "paid"
  );
}
