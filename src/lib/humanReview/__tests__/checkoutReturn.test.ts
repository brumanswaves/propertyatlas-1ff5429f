import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { matchesCheckout, readCheckout, rememberCheckout } from "../checkoutReturn";

const parcel = "csg:lpi:c00000010000004200000";
const request = "11111111-1111-4111-8111-111111111111";
const url = new URL(
  "https://buy.stripe.com/local?client_reference_id=" +
    request +
    "&prefilled_email=private@example.invalid",
);
const payload = {
  clientReferenceId: request,
  orderKind: "easy_erf_investigation",
  currency: "zar",
  livemode: true,
  paymentStatus: "paid",
};
const row = {
  user_id: "buyer",
  parcel_id: parcel,
  review_request_id: request,
  price_cents: 99900,
  payload,
};
const remember = (link = url) => rememberCheckout("buyer", parcel, "live", request, link);
let value: string | null;

describe("Checkout return from the current browser tab", () => {
  beforeEach(() => {
    value = null;
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: () => value,
        removeItem: () => {
          value = null;
        },
        setItem: (_key: string, v: string) => {
          value = v;
        },
      },
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  it("does not store the URL or buyer email and never chooses the most recent order", () => {
    remember();
    expect(Object.keys(JSON.parse(value!)).sort()).toEqual([
      "mode",
      "owner",
      "parcel",
      "request",
      "started",
    ]);
    expect(value).not.toContain("private");
    const ref = readCheckout("buyer")!;
    expect(matchesCheckout(ref, row)).toBe(true);
    for (const change of [
      { review_request_id: "older" },
      { user_id: "other" },
      { parcel_id: "other" },
      { price_cents: 1 },
      { payload: null },
    ]) {
      expect(matchesCheckout(ref, { ...row, ...change })).toBe(false);
    }
    for (const change of [
      { livemode: false },
      { currency: "usd" },
      { paymentStatus: "unpaid" },
      { orderKind: "other" },
      { clientReferenceId: "older" },
    ]) {
      expect(matchesCheckout(ref, { ...row, payload: { ...payload, ...change } })).toBe(false);
    }
  });
  it.each(["c", "g"])("accepts the matching live /%s/pay/ page without storing it", (path) => {
    const id = "cs_live_fixture";
    const page = new URL(`https://checkout.stripe.com/${path}/pay/${id}#opaque`);
    rememberCheckout("buyer", parcel, "live", request, page, id);
    expect(readCheckout("buyer")).toMatchObject({ request, parcel, mode: "live" });
    expect(value).not.toContain(id);
    expect(value).not.toContain("opaque");
  });
  it("rejects other pages, modes and session IDs before remembering a checkout", () => {
    const id = "cs_live_fixture";
    const page = "https://checkout.stripe.com/g/pay/" + id;
    for (const href of [
      page + "2",
      page + "?extra=1",
      page + "/extra",
      page.replace("/g/", "/x/"),
      page.replace("https:", "http:"),
      page.replace("checkout.", "user@checkout."),
      page.replace(".com", ".com:4433"),
      page.replace(".com", ".com.example.invalid"),
    ]) {
      expect(() => rememberCheckout("buyer", parcel, "live", request, new URL(href), id)).toThrow(
        /match/,
      );
    }
    const testId = "cs_test_fixture";
    const testPage = new URL(page.replace(id, testId));
    expect(() => rememberCheckout("buyer", parcel, "live", request, testPage, testId)).toThrow(
      /match/,
    );
    expect(() => rememberCheckout("buyer", parcel, "test", request, new URL(page), id)).toThrow(
      /match/,
    );
    expect(value).toBeNull();
  });
  it("drops hints on account changes, malformed storage and expiry", () => {
    vi.useFakeTimers();
    remember();
    expect(readCheckout("someone else")).toBeNull();
    expect(readCheckout("buyer")).toBeNull();
    value = "{";
    expect(readCheckout("buyer")).toBeNull();
    remember();
    vi.advanceTimersByTime(86400000);
    expect(readCheckout("buyer")).toBeNull();
  });
  it("blocks missing, duplicate and conflicting references", () => {
    for (const query of [
      "",
      "?client_reference_id=wrong",
      "?client_reference_id=" + request + "&client_reference_id=" + request,
    ]) {
      expect(() => remember(new URL("https://buy.stripe.com/local" + query))).toThrow(/match/);
    }
    expect(value).toBeNull();
  });
  it("fails safely without tab storage", () => {
    vi.stubGlobal("window", {
      get sessionStorage() {
        throw Error("unavailable");
      },
    });
    expect(() => remember()).toThrow(/storage/);
    expect(readCheckout("buyer")).toBeNull();
  });
});
