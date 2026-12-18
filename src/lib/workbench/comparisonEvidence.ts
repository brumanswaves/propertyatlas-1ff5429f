import { supabase } from "@/integrations/supabase/client";
import { readPropertyWithSession } from "./propertySession";
import { outlineFromRing } from "@/lib/search/parcelOutline";
import { askingPrice, type ComparePlot } from "./compareSavedPlots";
import { SAVED_INVESTIGATION_PROJECTION_VERSION } from "./savedInvestigationProjection";

// Fetch only after both bookmarks are chosen. Never request documents, listing bodies,
// links, report text, user notes or entire user_data. Keep this out of list requests.
const sample = 5;
const market = [
  "parcelId",
  "askingPrice",
  "relationship",
  "listingRole",
  "confidence",
  "includeInSummary",
  "updatedAt",
  "importedListing->userConfirmedAttachment",
];
const projection = {
  version: "version",
  projectionId: "parcelId",
  identity: "identityStatus",
  diagrams: "sgDiagramAttachmentCount",
  zone: "planning->zoneCode",
  confirmedZone: "planning->userConfirmedZoneCode",
  skipped: "investigation->skippedStepIds",
};
export const comparisonSelect = [
  "user_id",
  "parcel_id",
  "created_at",
  "normalized:user_data->normalizedParcel->id",
  "source:user_data->normalizedParcel->source",
  "layer:user_data->normalizedParcel->layer",
  "test:user_data->normalizedParcel->rawProperties->propertyatlas_test_geometry",
  "fallback:user_data->normalizedParcel->rawProperties->propertyatlas_fallback",
  "ring:user_data->parcelRing",
  "workingAddress:user_data->marketAddressIntelligence->userConfirmedAddress->formattedAddress",
  ...Object.entries(projection).map(
    ([alias, key]) => alias + ":user_data->easyErfInvestigation->" + key,
  ),
  ...Array.from({ length: sample }, (_, i) =>
    market.map(
      (key, k) => "m" + i + "f" + k + ":user_data->savedMarketEvidence->" + i + "->" + key,
    ),
  ).flat(),
  "more:user_data->savedMarketEvidence->" + sample + "->parcelId",
].join(",");

export function shortLabel(v: unknown) {
  return typeof v === "string" && /^[\p{L}\p{N}][\p{L}\p{N} .,/()&'-]{0,72}$/u.test(v.trim())
    ? v.trim()
    : null;
}

type Row = Record<string, unknown>;
export function comparisonEvidence(rows: unknown, owner: string, plot: ComparePlot) {
  if (!owner || !plot.createdAt || !Array.isArray(rows) || rows.length !== 1)
    throw Error("Bookmark changed");
  const r: Row = rows[0];
  if (
    !r ||
    r.user_id !== owner ||
    r.parcel_id !== plot.id ||
    r.created_at !== plot.createdAt ||
    r.normalized !== plot.id ||
    r.source !== "csg" ||
    r.test ||
    r.fallback === "test" ||
    plot.identity === "Uncertain"
  )
    throw Error("Check plot identity");
  const valid = r.version === SAVED_INVESTIGATION_PROJECTION_VERSION && r.projectionId === plot.id;
  if (valid && r.identity === "uncertain") throw Error("Check plot identity");
  const shape = r.layer === "csg-parcels" && !r.fallback ? outlineFromRing(r.ring) : null;
  const outline =
    shape && plot.area && Math.abs(shape.area - plot.area) <= plot.area * 0.05 ? shape : null;
  const listings: Array<{ price: number; date: string | null }> = [];
  const nearby: number[] = [];
  for (let i = 0; i < sample; i++) {
    const [id, price, relationship, role, confidence, include, updated, attached] = market.map(
      (_, k) => r["m" + i + "f" + k],
    );
    if (
      id !== plot.id ||
      typeof price !== "number" ||
      !askingPrice(String(price)) ||
      !["high", "medium"].includes(String(confidence)) ||
      (relationship === "target_asset" && attached != null && attached !== true)
    )
      continue;
    if (relationship === "target_asset" && (role === "subject_active_listing" || role == null)) {
      listings.push({
        price,
        date:
          typeof updated === "string" && Number.isFinite(Date.parse(updated))
            ? new Date(updated).toISOString().slice(0, 10)
            : null,
      });
    }
    if (
      role === "comparable_evidence" &&
      include === true &&
      ["vacant_land_comp", "same_street_comp", "same_node_comp", "same_suburb_comp"].includes(
        String(relationship),
      )
    )
      nearby.push(price);
  }
  const zone = valid ? shortLabel(r.zone) : null;
  const confirmedZone = valid ? shortLabel(r.confirmedZone) : null;
  return {
    outline,
    workingAddress: shortLabel(r.workingAddress),
    zone,
    confirmedZone,
    diagrams:
      valid && typeof r.diagrams === "number" && Number.isSafeInteger(r.diagrams) && r.diagrams >= 0
        ? r.diagrams
        : null,
    skipped:
      valid && Array.isArray(r.skipped)
        ? new Set(r.skipped.filter((v) => typeof v === "string" && v)).size
        : null,
    listing: listings.length === 1 && !r.more ? listings[0] : null,
    multiple: listings.length > 1,
    partial: !!r.more,
    nearby: nearby.sort((a, b) => a - b),
  };
}
export type PlotEvidence = ReturnType<typeof comparisonEvidence>;

export async function loadComparisonEvidence(
  plot: ComparePlot,
  owner: string,
  signal: AbortSignal,
) {
  const result = await readPropertyWithSession(supabase.auth, owner, signal, (access) =>
    supabase
      .from("saved_properties")
      .select(comparisonSelect)
      .eq("user_id", owner)
      .eq("parcel_id", plot.id)
      .setHeader("Authorization", "Bearer " + access)
      .abortSignal(signal),
  );
  if (result.error) throw Error("Property details unavailable");
  return comparisonEvidence(result.data, owner, plot);
}

// Only compare totals after the buyer has supplied both budgets. A blank isn't zero.
export function budgetDifference(asks: (number | null)[], inputs: string[]) {
  const totals = inputs.map((s, i) => {
    const extra = s.trim() === "0" ? 0 : askingPrice(s);
    if (extra == null || asks[i] == null) return null;
    const total = asks[i] + extra;
    return Number.isSafeInteger(total) ? total : null;
  });
  return { totals, delta: totals[0] != null && totals[1] != null ? totals[0] - totals[1] : null };
}
