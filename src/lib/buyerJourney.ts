// Ephemeral QA hook. No network, stable identifier, URL, query, account or document.
const stages = [
  "visit",
  "erf_search",
  "address_search",
  "map_open",
  "candidates",
  "no_results",
  "unavailable",
  "property_open",
  "preview",
  "scope_view",
  "checkout_start",
  "checkout_failure",
  "report_open",
] as const;
export type BuyerStage = (typeof stages)[number];
export function stage(name: BuyerStage) {
  if (typeof window !== "undefined" && stages.includes(name))
    window.dispatchEvent(new CustomEvent("easy-erf:journey", { detail: name }));
}

// This can only hide checkout. Server-side arming, eligibility and payment checks remain mandatory.
export function ordersOpen() {
  // Private phone test. No host setting may open checkout.
  return false;
}
