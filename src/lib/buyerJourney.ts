import { useEffect, useState } from "react";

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
let pending: Promise<boolean> | undefined;

function readAvailability() {
  pending ??= import("@/integrations/supabase/client")
    .then(async ({ supabase }) => {
      const { data, error } = await supabase.functions.invoke("easy-erf-r999-checkout", {
        body: { action: "public_status" },
      });
      return !error && data?.ok === true && data.available === true;
    })
    .catch(() => false)
    .finally(() => {
      pending = undefined;
    });
  return pending;
}

export function useOrdersOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void readAvailability().then((value) => {
        if (active) setOpen(value);
      });
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return open;
}
