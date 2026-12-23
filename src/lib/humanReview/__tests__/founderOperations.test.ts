import { describe, expect, it } from "vitest";
import {
  isLiveQueueItem,
  livePaymentState,
  orderStatus,
  paymentKind,
  southAfricaTime,
  workStep,
} from "../founderOperations";

const request = "11111111-1111-4111-8111-111111111111";
const payload = {
  orderKind: "easy_erf_investigation",
  livemode: true,
  clientReferenceId: request,
  paymentStatus: "paid",
  currency: "zar",
};
const order = {
  id: "33333333-3333-4333-8333-333333333333",
  provider: "stripe",
  user_id: "buyer",
  review_request_id: request,
  parcel_id: "csg:lpi:c00000010000004200000",
  price_cents: 99900,
  payload,
};
const checks = [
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
].map((id) => ({ id, inspectable: true, status: "pass" }));
const live = {
  checkoutMode: "live",
  checkoutAccess: "public",
  liveArmed: true,
  liveCheckoutGateOpen: true,
  checks: [
    ...checks,
    { id: "live-disarmed", inspectable: true, status: "fail" },
    { id: "webhook-signature-match", inspectable: false, status: "unknown" },
  ],
};
describe("Founder payment operations", () => {
  it("separates the prelaunch switch-off check from live settings", () => {
    expect(livePaymentState(live)).toEqual({ open: true, healthy: true });
    expect(livePaymentState({ ...live, checkoutAccess: "private" }).healthy).toBe(true);
    for (const change of [
      { liveArmed: false },
      { checkoutMode: "test" },
      { liveCheckoutGateOpen: false },
      { checkoutAccess: "closed" },
      { checkoutAccess: undefined },
    ]) {
      expect(livePaymentState({ ...live, ...change })).toEqual({ open: false, healthy: false });
    }
  });
  it("does not suppress real warnings or incomplete observations", () => {
    for (const check of checks) {
      for (const status of ["unknown", "fail"])
        expect(
          livePaymentState({
            ...live,
            checks: live.checks.map((c) => (c === check ? { ...c, status } : c)),
          }),
        ).toEqual({ open: true, healthy: false });
      expect(
        livePaymentState({ ...live, checks: live.checks.filter((c) => c !== check) }).healthy,
      ).toBe(false);
    }
    expect(
      livePaymentState({
        ...live,
        checks: [...live.checks, { id: "new-check", inspectable: true, status: "fail" }],
      }).healthy,
    ).toBe(false);
  });
  it("counts only matched live R999 orders, regardless of investigation progress", () => {
    expect(paymentKind(order)).toBe("paid");
    expect(paymentKind({ ...order, provider: "another" })).toBe("other");
    expect(paymentKind({ ...order, payload: { ...payload, livemode: false } })).toBe("test");
    for (const change of [
      { id: "invalid" },
      { user_id: null },
      { review_request_id: null },
      { price_cents: 999 },
      { parcel_id: "missing" },
      { payload: null },
    ])
      expect(paymentKind({ ...order, ...change })).toBe("check");
    for (const change of [
      { paymentStatus: "unpaid" },
      { currency: "usd" },
      { livemode: "true" },
      { orderKind: "other" },
      { clientReferenceId: "different" },
    ])
      expect(paymentKind({ ...order, payload: { ...payload, ...change } })).toBe("check");
    expect(southAfricaTime("2026-01-01T22:03:00Z")).toContain("00:03 SAST");
  });
  it("keeps tests out of Up Next and treats stopped work as recovery", () => {
    const item = {
      ...order,
      report_type: "human_review",
      status: "paid",
      status_enum: "paid",
      payment_mode: "LIVE" as const,
      created_at: "",
      updated_at: "",
      completed_at: null,
      has_property_reference: true,
      has_review_focus: true,
      has_report_content: false,
    };
    expect(isLiveQueueItem(item)).toBe(true);
    expect(isLiveQueueItem({ ...item, payment_mode: "TEST" })).toBe(false);
    expect(isLiveQueueItem({ ...item, payment_mode: "UNKNOWN" })).toBe(false);
    expect(isLiveQueueItem({ ...item, price_cents: 90 })).toBe(false);
    for (const [status_enum, label] of [
      ["paid", "Waiting to start"],
      ["fulfilling", "In progress"],
      ["failed", "Needs recovery"],
      ["complete", "Delivered"],
      ["unexpected", "Check status"],
    ])
      expect(workStep(orderStatus({ ...item, status_enum })).label).toBe(label);
  });
});
