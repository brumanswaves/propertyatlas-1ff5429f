import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { inspectEasyErfPaymentLink } from "../../../supabase/functions/_shared/easyErfR999LaunchReadiness";
import {
  fixedPaymentLinkFixture,
  fixedLineItemFixture,
} from "../payments/__tests__/fixedPaymentLinkFixture";

function routeSource(name: string) {
  return readFileSync(join(process.cwd(), "src", "routes", name), "utf8");
}

function componentSource(name: string) {
  return readFileSync(join(process.cwd(), "src", "components", "property", name), "utf8");
}

function projectSource(...parts: string[]) {
  return readFileSync(join(process.cwd(), ...parts), "utf8");
}

describe("public Easy Erf product truth guardrails", () => {
  it("does not revive the retired fake report-order flow", () => {
    const source = routeSource("reports.tsx");

    expect(source).not.toContain('from("report_orders")');
    expect(source).not.toContain("Order placed (pending)");
    expect(source).not.toContain("Order report");
    expect(source).toMatch(/does not currently process payment/i);
  });

  it("does not publish subscription terms while no subscription is sold", () => {
    const source = routeSource("subscriptions.tsx");

    expect(source).not.toMatch(/subscriptions automatically renew/i);
    expect(source).not.toMatch(/partial-period refunds/i);
    expect(source).not.toMatch(/cancel your subscription at any time/i);
    expect(source).toMatch(/does not currently sell a subscription/i);
  });

  it("does not fake contact or partnership delivery in browser state", () => {
    for (const route of ["contact.tsx", "partnerships.tsx"]) {
      const source = routeSource(route);
      expect(source).not.toContain("setSent(true)");
      expect(source).not.toMatch(/your (message|inquiry) has been received/i);
      expect(source).toMatch(/not yet connected/i);
    }
  });

  it("keeps How It Works free of retired scoring and modelled-value promises", () => {
    const source = routeSource("how-it-works.tsx");

    expect(source).not.toMatch(/estimated value/i);
    expect(source).not.toMatch(/investor and development scores/i);
    expect(source).not.toMatch(/save and monitor/i);
    expect(source).not.toMatch(/unlock deeper insights/i);
    expect(source).toMatch(/Guided Investigation/);
    expect(source).toMatch(/Site Potential/);
    expect(source).toMatch(/Easy Erf Report/);
  });

  it("keeps the current commercial decision explicit on the Done-for-You investigation", () => {
    const source = routeSource("pricing.tsx");
    const scope = projectSource("src", "lib", "humanReview", "scope.ts");

    expect(scope).toContain(
      'DONE_FOR_YOU_INVESTIGATION_NAME = "Done-for-You Property Investigation"',
    );
    expect(scope).toContain('"You choose the property. We do the investigation."');
    expect(source).toContain("{DONE_FOR_YOU_INVESTIGATION_NAME} · R999");
    expect(source).toMatch(/once-off · one property · no subscription/i);
    expect(source).toMatch(/Where should the reviewer put extra attention\?/i);
    expect(source).toMatch(/Every R999 order includes the standard Easy Erf investigation/i);
    expect(source).toMatch(/Tell the reviewer what you are considering/i);
    expect(source).toMatch(/One-time R999 payment\. No recurring subscription\./i);
    expect(source).not.toMatch(/R\s*[\d,.]+\s*(?:\/|per)\s*month/i);
    expect(source).not.toMatch(/subscriptions automatically renew|auto-renew/i);
  });

  it("keeps the R999 Done-for-You investigation controlled and fail-closed for live launch", () => {
    const source = routeSource("pricing.tsx");
    const scope = projectSource("src", "lib", "humanReview", "scope.ts");
    const checkout = projectSource("supabase", "functions", "easy-erf-r999-checkout", "index.ts");

    expect(source).toContain("HUMAN_REVIEW_FOCUS_OPTIONS.map");
    expect(source).toContain("{HUMAN_REVIEW_SCOPE_BOUNDARY}");
    expect(source).toContain("{HUMAN_REVIEW_SCOPE_ACKNOWLEDGEMENT}");
    expect(source).toContain("HUMAN_REVIEW_NOT_INCLUDED.map");
    expect(scope).toContain("DONE_FOR_YOU_STANDARD_INVESTIGATION_ITEMS");
    expect(scope).toContain('label: "Overall Property Check"');
    expect(scope).toContain('shortLabel: "Property Check"');
    expect(scope).toContain('label: "Property Potential"');
    expect(scope).toContain('label: "Check My Intended Use"');
    expect(scope).not.toContain('label: "Before I Buy"');
    expect(source).toContain('supabase.functions.invoke("easy-erf-r999-checkout"');
    expect(source).toContain('checkoutMode !== "live"');
    expect(source).toContain('url.hostname !== "checkout.stripe.com"');
    expect(scope).toMatch(/does not provide legal, tax, engineering, architectural, valuation/i);
    expect(source).toMatch(
      /does not invent a construction quotation or\s+per-m² build-cost estimate/i,
    );
    expect(source).toContain("selectionReady && hasConfirmedParcel && hostedVisit && invited");
    expect(projectSource("src", "lib", "buyerJourney.ts")).toContain(
      "data?.ok === true && data.available === true",
    );
    expect(checkout).toContain("EASY_ERF_R999_PUBLIC_PRICE_ID");
    expect(scope).toMatch(/buy \/ do-not-buy recommendation/i);
    expect(source).not.toMatch(/ask us anything|what do you want to know/i);
    expect(checkout).toContain("EASY_ERF_R999_PAYMENT_LINK_IDS");
    expect(checkout).toContain("STRIPE_SECRET_KEY");
    expect(checkout).toContain("EASY_ERF_R999_CHECKOUT_MODE");
    expect(checkout).toContain("EASY_ERF_R999_LIVE_ENABLED");
    expect(checkout).toContain("link.livemode !== expectedLivemode");
    expect(checkout).toMatch(
      /if\s*\(\s*!inspectEasyErfPaymentLink\([\s\S]*?\)\.contractValid\s*\)\s*continue;/,
    );
    expect(checkout).toContain("lineItems.has_more === false");
    expect(checkout).toContain(
      'verifiedUrl.searchParams.set("client_reference_id", requestRow.id)',
    );
    expect(checkout).toContain("mode: checkoutMode");
    expect(checkout).not.toMatch(/sk_(test|live)_|whsec_|plink_[A-Za-z0-9]{8,}/);
    expect(scope).not.toMatch(/guaranteed|approved building plan included/i);
  });

  it("requires the real fixed-total validator to reject invalid R999 checkout amounts", () => {
    const link = fixedPaymentLinkFixture(false);
    const item = fixedLineItemFixture();
    const valid = (
      changes: Partial<typeof item> = {},
      priceChanges: Partial<typeof item.price> = {},
      complete = true,
    ) =>
      inspectEasyErfPaymentLink(
        link,
        [{ ...item, ...changes, price: { ...item.price, ...priceChanges } }],
        false,
        complete,
      ).contractValid;

    expect(valid()).toBe(true);
    expect(valid({}, { unit_amount: 100_000 })).toBe(false);
    expect(valid({}, { currency: "usd" })).toBe(false);
    for (const amount of [99_800, 100_000]) {
      expect(valid({ amount_subtotal: amount })).toBe(false);
      expect(valid({ amount_total: amount })).toBe(false);
    }
    expect(valid({ amount_total: undefined })).toBe(false);
    expect(valid({}, {}, false)).toBe(false);
  });

  it("keeps active Site Potential deterministic", () => {
    const source = projectSource(
      "src",
      "components",
      "property",
      "dossier",
      "SitePotentialTab.tsx",
    );

    expect(source).toMatch(/Where could a building potentially fit\?/i);
    expect(source).toMatch(
      /buildable envelope on the map and the same limits from the street side/i,
    );
    expect(source).toMatch(/There are no AI house concepts, generated renders, or facade images/i);
    expect(source).not.toMatch(/generate a visual concept pack/i);
  });

  it("keeps the active workbench free of generated-concept completion semantics", () => {
    const source = componentSource("OfficialParcelPanel.tsx");

    expect(source).toMatch(/parcel\/map build envelope and street-side build lines/i);
    expect(source).toMatch(/review and accept the deterministic build envelope/i);
    expect(source).toMatch(/Accept the deterministic build envelope or skip Site Potential/i);
    expect(source).not.toMatch(/Concepts are visual starting points/i);
    expect(source).not.toMatch(/generate a visual concept pack/i);
    expect(source).not.toMatch(/Select a preferred concept/i);
  });

  it("does not claim stale investor scoring as a live roadmap capability", () => {
    const source = routeSource("roadmap.tsx");

    expect(source).not.toMatch(/Investor-grade scoring/i);
    expect(source).not.toMatch(/Premium research tools/i);
    expect(source).toMatch(/product direction, not a delivery calendar/i);
  });
});
