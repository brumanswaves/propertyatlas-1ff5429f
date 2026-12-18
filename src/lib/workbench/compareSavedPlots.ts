import {
  CANONICAL_AREA_KEYS,
  resolveParcelArea,
  statedAreaAliases,
} from "@/lib/evidence/parcelArea";
import type { DashboardMetadata, DashboardProgress } from "./dashboardMetadata";

export interface ComparePlot {
  id: string;
  createdAt?: string | null;
  title: string;
  place: string;
  portion: string | null;
  area: number | null;
  areaLabel: string;
  identity: string;
  progress: string;
  nextCheck: string;
  href: string;
  sizeDisputed?: boolean;
  address?: string;
  summary?: DashboardProgress;
  publicCode?: string;
  erf?: string | number | null;
}

export function savedPlotArea(row: DashboardMetadata, identityUncertain = false) {
  const raw: Record<string, unknown> = {};
  CANONICAL_AREA_KEYS.forEach((key, index) => {
    const value = row[`sizeField${index}`];
    if (typeof value === "string" || typeof value === "number") raw[key] = value;
  });
  const size = resolveParcelArea(raw);
  const mismatch = row.sizeParcelId != null && row.sizeParcelId !== row.parcel_id;
  const conflict = new Set(statedAreaAliases(raw).map((v) => v.value)).size > 1;
  const uncertain = identityUncertain || mismatch;
  const usable =
    !uncertain &&
    !conflict &&
    !row.sizeTest &&
    row.sizeParcelId === row.parcel_id &&
    row.sizeSource === "csg" &&
    row.parcel_id.startsWith("csg:") &&
    !size?.approximate;
  const area = usable && size ? size.areaM2 : null;
  return { area, size, conflict, uncertain };
}

export function areaDisagreement(
  saved: number | null | undefined,
  raw: Record<string, unknown> | undefined,
) {
  if (
    saved == null ||
    saved <= 0 ||
    !Number.isFinite(saved) ||
    !raw ||
    raw.propertyatlas_test_geometry
  )
    return null;
  const current = resolveParcelArea(raw);
  if (
    !current ||
    current.approximate ||
    new Set(statedAreaAliases(raw).map((f) => f.value)).size > 1
  )
    return null;
  if (Math.round(saved * 100) === Math.round(current.areaM2 * 100)) return null;
  return (
    "My Properties shows " +
    areaText(saved) +
    ". The map shows " +
    areaText(current.areaM2) +
    ". Check the survey diagram before comparing prices."
  );
}

export function comparisonPlot(
  row: DashboardMetadata,
  progress: DashboardProgress,
  title: string,
  href: string,
): ComparePlot {
  const { area, size, conflict, uncertain } = savedPlotArea(
    row,
    progress.identityStatus === "uncertain",
  );
  const place = Array.from(
    new Set(
      [row.minorRegion ?? row.town, row.municipality ?? row.majorRegion, row.province].filter(
        (v) => v != null && String(v).trim(),
      ),
    ),
  ).join(" · ");
  const imported = row.sizeFallback === "static";
  return {
    id: row.parcel_id,
    createdAt: row.created_at,
    title,
    href,
    summary: progress,
    erf: row.erfNumber ?? row.erf,
    address: !uncertain && typeof row.address === "string" ? row.address.trim() : undefined,
    publicCode:
      !uncertain &&
      row.sizeSource === "csg" &&
      row.sizeParcelId === row.parcel_id &&
      !row.sizeTest &&
      row.sizeFallback !== "test"
        ? row.parcel_id
        : undefined,
    place: place || "Location unknown",
    portion: row.portion == null || !String(row.portion).trim() ? null : String(row.portion),
    area,
    areaLabel: uncertain
      ? "Check plot match"
      : conflict
        ? "Sizes disagree"
        : area != null
          ? imported
            ? "Imported CSG"
            : "Saved CSG area"
          : size?.approximate && row.sizeParcelId === row.parcel_id
            ? "Map estimate only"
            : "Size unconfirmed",
    identity: uncertain
      ? "Uncertain"
      : progress.identityStatus === "looks_correct"
        ? "Checked by you"
        : progress.identityStatus === "checked"
          ? "Checked"
          : "Needs checking",
    progress: progress.started
      ? progress.currentStepIndex
        ? progress.currentStepLabel
        : "In progress"
      : "No start recorded",
    nextCheck: uncertain
      ? "Match the erf and portion to the deed first."
      : conflict
        ? "Resolve the size difference with the survey diagram."
        : area == null
          ? "Ask for the registered land size and diagram."
          : imported
            ? "Check the imported outline against the latest diagram."
            : "Check the deed for access rights and servitudes.",
  };
}

const number = new Intl.NumberFormat("en-ZA", { maximumFractionDigits: 2 });
export const areaText = (n: number) => number.format(n) + " m²";
export const rand = (n: number) => "R" + number.format(n);

export function askingPrice(value: string) {
  const input = value.trim();
  if (!/^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)$/.test(input)) return null;
  const amount = Number(input.replace(/\s/g, ""));
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

export function compareFigures(
  left: ComparePlot,
  right: ComparePlot,
  prices: Record<string, string>,
) {
  const figures = [left, right].map((plot) => {
    const input = prices[plot.id] ?? "";
    const amount = askingPrice(input);
    const rate =
      amount != null && !plot.sizeDisputed && plot.area != null && plot.area > 0
        ? Math.round((amount / plot.area) * 100) / 100
        : null;
    return {
      amount,
      invalid: !!input.trim() && amount == null,
      rate: rate != null && Number.isFinite(rate) && rate > 0 ? rate : null,
    };
  });
  const delta =
    !left.sizeDisputed && !right.sizeDisputed && left.area != null && right.area != null
      ? Math.round((left.area - right.area) * 100) / 100
      : null;
  const difference =
    figures[0].amount !== null && figures[1].amount !== null
      ? figures[0].amount - figures[1].amount
      : null;
  const [a, b] = figures;
  const rateDifference =
    a.rate !== null && b.rate !== null ? Math.round((a.rate - b.rate) * 100) / 100 : null;
  return { figures, delta, difference, rateDifference };
}

// In-tab handoff only. Neither the plot nor the signed-in account goes into the URL.
let pendingPlot: { owner: string; id: string; until: number } | null = null;
export function compareFromMap(owner: string, id: string) {
  pendingPlot = { owner, id, until: Date.now() + 30000 };
}
export function takeMapPlot(owner: string, plots: ComparePlot[]) {
  const target = pendingPlot;
  pendingPlot = null;
  if (!target || target.owner !== owner || Date.now() > target.until || plots.length < 2) return;
  const matches = plots.filter((p) => p.id === target.id);
  if (matches.length === 1) return matches[0].id;
}
