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
// undefined while loading, null when the service cannot confirm a status.
type OrdersOpen = boolean | null | undefined;
let pending: Promise<boolean | null> | undefined;

function readAvailability() {
  pending ??= import("@/integrations/supabase/client")
    .then(async ({ supabase }) => {
      const { data, error } = await supabase.functions.invoke("easy-erf-r999-checkout", {
        body: { action: "public_status" },
      });
      if (error) return null;
      if (data?.ok === true && data.available === true) return true;
      if (data?.ok === true && data.available === false) return false;
      return null;
    })
    .catch(() => null)
    .finally(() => {
      pending = undefined;
    });
  return pending;
}

export function useOrdersOpen(revision = 0): OrdersOpen {
  const [open, setOpen] = useState<OrdersOpen>(undefined);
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
  }, [revision]);
  return open;
}
