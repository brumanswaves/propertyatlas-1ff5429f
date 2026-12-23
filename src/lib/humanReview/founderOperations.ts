import { isConfirmedParcelId } from "../../../supabase/functions/_shared/easyErfStripePaymentContract";
import { matchesCheckout } from "./checkoutReturn";
import type { FounderQueueSummary } from "./founderQueueData";
import { isFullFounderOrderId } from "./founderQueueData";
import { reportOrderMode } from "./founderQueueSafety";

type Settings = {
  checkoutMode: string;
  checkoutAccess?: string;
  liveArmed: boolean;
  liveCheckoutGateOpen: boolean;
  checks: { id: string; inspectable: boolean; status: string }[];
};

const liveChecks = [
  "checkout-mode",
  "stripe-key-mode",
  "accepted-payment-link",
  "payment-return-url",
  "webhook-secret-present",
  "webhook-endpoint",
  "stripe-account-capability",
  "stripe-account-identity",
  "stripe-business-name",
  "stripe-business-url",
  "stripe-business-profile",
];

export function livePaymentState(settings: Settings) {
  const open =
    settings.checkoutMode === "live" &&
    settings.liveArmed === true &&
    settings.liveCheckoutGateOpen === true &&
    (settings.checkoutAccess === "public" || settings.checkoutAccess === "private");
  // The prelaunch rehearsal requires checkout to be off. That condition is
  // intentionally different in operation. Keep every other check intact.
  const healthy =
    open &&
    liveChecks.every((id) =>
      settings.checks.some((c) => c.id === id && c.inspectable && c.status === "pass"),
    ) &&
    settings.checks.every(
      (c) =>
        c.id === "live-disarmed" ||
        c.status === "pass" ||
        (c.id === "webhook-signature-match" && !c.inspectable && c.status === "unknown"),
    );
  return { open, healthy };
}

type PaymentRecord = Parameters<typeof matchesCheckout>[1] & { id: string; provider: string };

export function paymentKind(order: PaymentRecord) {
  if (order.provider !== "stripe") return "other";
  if (reportOrderMode(order.payload) === "TEST") return "test";
  const { user_id: owner, review_request_id: request, parcel_id: parcel } = order;
  if (
    !isFullFounderOrderId(order.id) ||
    !owner ||
    !request ||
    !parcel ||
    !isFullFounderOrderId(request) ||
    !isConfirmedParcelId(parcel)
  )
    return "check";
  return matchesCheckout({ owner, request, parcel, mode: "live" }, order) ? "paid" : "check";
}

export function isLiveQueueItem(order: FounderQueueSummary) {
  return (
    order.payment_mode === "LIVE" &&
    order.price_cents === 99900 &&
    order.provider === "stripe" &&
    !!order.parcel_id &&
    isConfirmedParcelId(order.parcel_id) &&
    ["paid", "processing", "failed", "ready"].includes(orderStatus(order))
  );
}

export function orderStatus(order: { status: string; status_enum: string | null }) {
  const status = (order.status_enum || order.status || "pending").toLowerCase();
  return status === "fulfilling"
    ? "processing"
    : ["complete", "completed", "delivered"].includes(status)
      ? "ready"
      : status;
}

export function workStep(status: string) {
  switch (status) {
    case "paid":
      return {
        label: "Waiting to start",
        action: "Start investigation",
        hint: "Match the customer and plot to the brief, then start the investigation.",
      };
    case "processing":
      return {
        label: "In progress",
        action: "Continue review",
        hint: "Finish the checks, save the evidence and review the exact report before delivery.",
      };
    case "failed":
      return {
        label: "Needs recovery",
        action: "Review stopped work",
        hint: "Check why work stopped. Reopen this order to keep the saved evidence. Do not charge again.",
      };
    case "ready":
      return {
        label: "Delivered",
        action: "Check delivery",
        hint: "Confirm the report is available and check the customer email status before any retry.",
      };
    default:
      return {
        label: "Check status",
        action: "Inspect order",
        hint: "Confirm the order status before starting work.",
      };
  }
}

const recordedTime = new Intl.DateTimeFormat("en-ZA", {
  timeZone: "Africa/Johannesburg",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export function southAfricaTime(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) ? recordedTime.format(date) + " SAST" : "Time unavailable";
}
