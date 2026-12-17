// Internal policy and normalization exercise only. This is not a vendor API schema.
// No credentials, browser provider registration, persistence, transport or payment authority.
import { expectedIdentityFromCanonicalLpi } from "../../../supabase/functions/_shared/erfExtractionContract";
import type { Field } from "./types";

export interface ReviewRequest {
  order: string;
  parcel: string;
  purpose: "investigation";
  authorizedForOrder: boolean;
  paidOrTestAuthorized: boolean;
  reviewerDisplayAllowed: boolean;
  maximumCents: number;
  quoteCents: number | null;
  nowMs: number;
  maxAgeMs: number;
}
export type ReviewResult =
  | {
      state:
        | "blocked"
        | "duplicate"
        | "unavailable"
        | "missing"
        | "conflict"
        | "outdated"
        | "reconcile";
    }
  | {
      state: "for_review";
      indicativeZar: Field<number>;
      redistributionAllowed: false;
      aiAllowed: false;
    };

function asRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

// Input is an internal projection AFTER an eventual licensed server adapter.
// A value here grants no customer display, report inclusion, copy or AI rights.
function assess(input: unknown, lpi: string, now: number, maxAge: number): ReviewResult {
  if (!Array.isArray(input)) return { state: "unavailable" };
  if (input.length === 0) return { state: "missing" };
  if (input.length !== 1) return { state: "conflict" };
  const row: unknown = input[0];
  if (!asRecord(row) || row.lpi !== lpi) return { state: "conflict" };
  if (row.estimateZar == null) return { state: "missing" };
  if (
    typeof row.estimateZar !== "number" ||
    !Number.isFinite(row.estimateZar) ||
    row.estimateZar <= 0 ||
    row.estimateZar > Number.MAX_SAFE_INTEGER
  )
    return { state: "unavailable" };
  const date = typeof row.asOfUtc === "string" ? Date.parse(row.asOfUtc) : NaN;
  if (
    !Number.isFinite(date) ||
    new Date(date).toISOString() !== row.asOfUtc ||
    date > now ||
    now - date > maxAge
  )
    return { state: "outdated" };
  return {
    state: "for_review",
    redistributionAllowed: false,
    aiAllowed: false,
    indicativeZar: {
      value: row.estimateZar,
      compliance: {
        source: "lightstone",
        displayAllowed: false,
        storageAllowed: false,
        cachingAllowed: false,
        lastUpdated: new Date(date).toISOString(),
        note: "Synthetic reviewer exercise. No external display or reuse.",
      },
    },
  };
}

// An isolated scenario models one pre-bound order. Never use an in-memory reservation
// for real purchases. Production requires an atomic, durable server-side spend ledger.
export function syntheticReviewScenario(
  binding: { order: string; parcel: string },
  fixture: () => Promise<unknown>,
) {
  const { order, parcel } = binding;
  let reserved = false;
  return async (request: ReviewRequest): Promise<ReviewResult> => {
    const { lpiCode, erfNumber } = expectedIdentityFromCanonicalLpi(parcel);
    const { maximumCents, quoteCents, nowMs, maxAgeMs } = request;
    if (
      !order.trim() ||
      request.order !== order ||
      request.parcel !== parcel ||
      !lpiCode ||
      !erfNumber ||
      erfNumber === "0" ||
      request.purpose !== "investigation" ||
      request.authorizedForOrder !== true ||
      request.paidOrTestAuthorized !== true ||
      request.reviewerDisplayAllowed !== true ||
      !Number.isSafeInteger(nowMs) ||
      nowMs <= 0 ||
      !Number.isSafeInteger(maxAgeMs) ||
      maxAgeMs <= 0 ||
      !Number.isSafeInteger(maximumCents) ||
      maximumCents < 0 ||
      quoteCents === null ||
      !Number.isSafeInteger(quoteCents) ||
      quoteCents < 0 ||
      quoteCents > maximumCents
    )
      return { state: "blocked" };
    if (reserved) return { state: "duplicate" };
    reserved = true;
    try {
      return assess(await fixture(), lpiCode, nowMs, maxAgeMs);
    } catch {
      return { state: "reconcile" };
    }
  };
}
