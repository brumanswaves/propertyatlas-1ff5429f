import type { Geometry, Position } from "geojson";
import {
  type IndexedOfficialParcel,
  buildOfficialParcelIndex,
  type OfficialParcelFeature,
} from "@/lib/search/officialParcelIndex";

export type PropertySearchConfidence =
  | "exact_official_match"
  | "address_inside_official_parcel"
  | "likely_nearby_parcel"
  | "address_only"
  | "no_match";

export type PropertySearchExactMatchBasis = "lpi" | "parcel_key" | "erf_portion_area";

export interface ParsedPropertyQuery {
  raw: string;
  normalized: string;
  terms: string[];
  lpi?: string;
  parcelKey?: string;
  erfNumber?: string;
  portion?: string;
  areaText?: string;
  coordinate?: { lat: number; lng: number };
  isAddressLike: boolean;
}

export interface PropertySearchResult {
  id: string;
  parcel?: IndexedOfficialParcel;
  title: string;
  subtitle: string;
  matchReason: string;
  confidence: PropertySearchConfidence;
  exactMatchBasis?: PropertySearchExactMatchBasis;
  sourceLabel: string;
  fields: {
    erf?: string;
    portion?: string;
    lpi?: string;
    parcelKey?: string;
    town?: string;
    municipality?: string;
    province?: string;
  };
  distanceMeters?: number;
}

type Candidate = {
  parcel: IndexedOfficialParcel;
  score: number;
  matchReason: string;
  confidence: PropertySearchConfidence;
  exactMatchBasis?: PropertySearchExactMatchBasis;
};

export interface OfficialParcelSearchOptions {
  visibleAreaTerms?: string[];
  loadedAreaTerms?: string[];
}

export function normalizePropertyText(value: string | number | null | undefined): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/['"]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9.-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function canonicalCode(value: string | undefined): string | undefined {
  if (!value) return undefined;
  return value.replace(/[^a-z0-9]/gi, "").toLowerCase() || undefined;
}

function parseCoordinate(normalized: string): { lat: number; lng: number } | undefined {
  const match = normalized.match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
  if (!match) return undefined;
  const first = Number(match[1]);
  const second = Number(match[2]);
  if (!Number.isFinite(first) || !Number.isFinite(second)) return undefined;
  if (Math.abs(first) <= 90 && Math.abs(second) <= 180) return { lat: first, lng: second };
  if (Math.abs(second) <= 90 && Math.abs(first) <= 180) return { lat: second, lng: first };
  return undefined;
}

export function parsePropertyQuery(query: string): ParsedPropertyQuery {
  const raw = query;
  const normalized = normalizePropertyText(query);
  const terms = normalized ? normalized.split(" ") : [];
  const compact = query.replace(/[^a-z0-9]/gi, "");
  const lpi = canonicalCode(compact.match(/^[a-z]\d{20}$/i)?.[0]);
  const parcelKey = canonicalCode(compact.match(/^e\d{3}[a-z0-9]{7,32}$/i)?.[0]);
  const coordinate = parseCoordinate(normalized);

  let erfNumber = normalized.match(/\berf\s+(\d+)\b/)?.[1];
  let portion = normalized.match(/\bportion\s+(\d+)\s+erf\s+(\d+)\b/)?.[1];
  const portionErf = normalized.match(/\bportion\s+(\d+)\s+erf\s+(\d+)\b/);
  const erfPortion = normalized.match(/\berf\s+(\d+)\s+portion\s+(\d+)\b/);
  if (portionErf) {
    portion = portionErf[1];
    erfNumber = portionErf[2];
  } else if (erfPortion) {
    erfNumber = erfPortion[1];
    portion = erfPortion[2];
  } else if (!erfNumber && /^\d{2,7}$/.test(normalized)) {
    erfNumber = normalized;
  } else if (!erfNumber) {
    const leadingErfArea = normalized.match(/^(\d{2,7})\s+(.+)$/);
    if (
      leadingErfArea &&
      /[a-z]/.test(leadingErfArea[2]) &&
      !/\b(road|rd|street|st|avenue|ave|lane|drive|close|crescent|way|straat|weg|laan)\b/.test(
        leadingErfArea[2],
      )
    ) {
      erfNumber = leadingErfArea[1];
    }
  }

  const areaText = normalized
    .replace(/\berf\s+\d+\b/, "")
    .replace(/\bportion\s+\d+\b/, "")
    .replace(/^\d+\s*/, "")
    .trim();
  const isAddressLike =
    Boolean(normalized && /[a-z]/.test(normalized)) && !lpi && !parcelKey && !erfNumber;
  return {
    raw,
    normalized,
    terms,
    lpi,
    parcelKey,
    erfNumber,
    portion,
    areaText: areaText || undefined,
    coordinate,
    isAddressLike,
  };
}

function parcelText(parcel: IndexedOfficialParcel): string {
  return normalizePropertyText(
    [
      parcel.erf,
      parcel.portion,
      parcel.lpi,
      parcel.parcelKey,
      parcel.town,
      parcel.municipality,
      parcel.province,
      parcel.displayAreaLabel,
    ].join(" "),
  );
}

function areaTerms(value: string | undefined): string[] {
  return normalizePropertyText(value)
    .replace(/\bsaint\b/g, "st")
    .split(" ")
    .filter(Boolean);
}

function hasCompatibleAreaContext(
  parcel: IndexedOfficialParcel,
  areaText: string | undefined,
): boolean {
  const queryTerms = areaTerms(areaText);
  if (!queryTerms.length) return false;
  const aliases = [parcel.properties.MAJ_REGION, parcel.properties.MAJOR_REGION].filter(
    (v): v is string =>
      typeof v === "string" &&
      !!v.trim() &&
      normalizePropertyText(v) !== normalizePropertyText(parcel.municipality),
  );
  const names = [parcel.town, ...aliases];
  if (
    !names.some((name) => {
      const tokens = areaTerms(name);
      return tokens.length > 0 && tokens.every((t) => queryTerms.includes(t));
    })
  )
    return false;
  const parcelTerms = new Set(
    areaTerms(
      [...names, parcel.municipality, parcel.province, parcel.displayAreaLabel]
        .filter(Boolean)
        .join(" "),
    ),
  );
  return queryTerms.every((term) => parcelTerms.has(term));
}

function scoreParcel(
  parcel: IndexedOfficialParcel,
  parsed: ParsedPropertyQuery,
  options: OfficialParcelSearchOptions = {},
): Candidate | null {
  let score = 0;
  let reason = "Possible official parcel match";
  let confidence: PropertySearchConfidence = "likely_nearby_parcel";
  let exactMatchBasis: PropertySearchExactMatchBasis | undefined;
  const text = parcelText(parcel);

  if (parsed.lpi && parcel.lpi === parsed.lpi) {
    return {
      parcel,
      score: 1000,
      matchReason: "Exact CSG LPI match",
      confidence: "exact_official_match",
      exactMatchBasis: "lpi",
    };
  }
  if (parsed.parcelKey && parcel.parcelKey === parsed.parcelKey) {
    return {
      parcel,
      score: 980,
      matchReason: "Exact CSG parcel key match",
      confidence: "exact_official_match",
      exactMatchBasis: "parcel_key",
    };
  }

  if (parsed.lpi || parsed.parcelKey) return null;
  if (parsed.erfNumber) {
    if (parcel.erf !== parsed.erfNumber) return null;
    score += 250;
    reason = "Official erf number match";
    if (parsed.portion !== undefined) {
      if (parcel.portion !== parsed.portion) return null;
      score += 120;
      reason = "Official erf and portion match";
    }
    if (parsed.areaText) {
      const queryAreaTerms = areaTerms(parsed.areaText);
      const hits = queryAreaTerms.filter((term) => text.includes(term)).length;
      score += hits * 45;
      if (parsed.portion !== undefined && hasCompatibleAreaContext(parcel, parsed.areaText)) {
        confidence = "exact_official_match";
        exactMatchBasis = "erf_portion_area";
        reason = "Official erf and portion match";
      } else {
        reason = hasCompatibleAreaContext(parcel, parsed.areaText)
          ? "Town matches. Check the portion."
          : "The town you entered does not match or is missing. Verify the location.";
      }
    } else if (options.loadedAreaTerms?.length || options.visibleAreaTerms?.length) {
      const terms = options.loadedAreaTerms ?? options.visibleAreaTerms ?? [];
      const hits = terms.filter((term) => text.includes(term)).length;
      score += hits * 35;
      if (hits > 0) reason = "Official erf match inside loaded map area";
    }
    return { parcel, score, matchReason: reason, confidence, exactMatchBasis };
  }

  if (parsed.isAddressLike && parsed.terms.length) {
    // A township can sit inside a different named town. Use a whole town alias
    // for a location hint only. No address text can confirm an erf.
    const terms = new Set(areaTerms(parsed.normalized));
    const matchesTown = [parcel.properties.MAJ_REGION, parcel.properties.MAJOR_REGION].some(
      (alias) => {
        if (
          typeof alias !== "string" ||
          normalizePropertyText(alias) === normalizePropertyText(parcel.municipality)
        )
          return false;
        const town = areaTerms(alias);
        return town.some((term) => term.length > 2) && town.every((term) => terms.has(term));
      },
    );
    const hits =
      parsed.terms.filter((term) => term.length > 2 && text.includes(term)).length +
      (matchesTown ? 1 : 0);
    if (!hits) return null;
    score = hits * 25;
    confidence = "address_only";
    reason = "Address or area text matches current official parcel fields";
    return { parcel, score, matchReason: reason, confidence };
  }

  return null;
}

export function rankParcelCandidates(
  candidates: Candidate[],
  parsedQuery: ParsedPropertyQuery,
): Candidate[] {
  return [...candidates].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (parsedQuery.portion !== undefined) {
      const aPortion = a.parcel.portion === parsedQuery.portion ? 1 : 0;
      const bPortion = b.parcel.portion === parsedQuery.portion ? 1 : 0;
      if (bPortion !== aPortion) return bPortion - aPortion;
    }
    return a.parcel.id.localeCompare(b.parcel.id);
  });
}

export function buildPropertySearchResult(
  parcel: IndexedOfficialParcel,
  matchReason: string,
  confidence: PropertySearchConfidence,
  exactMatchBasis?: PropertySearchExactMatchBasis,
): PropertySearchResult {
  const subject = parcel.erf ? `Erf ${parcel.erf}` : "Official parcel";
  const portion = parcel.portion ? `, Portion ${parcel.portion}` : "";
  return {
    id: parcel.id,
    parcel,
    title: `${subject}${portion}`,
    subtitle: parcel.displayAreaLabel,
    matchReason,
    confidence,
    exactMatchBasis,
    sourceLabel: parcel.sourceLabel,
    fields: {
      erf: parcel.erf,
      portion: parcel.portion,
      lpi: parcel.lpi,
      parcelKey: parcel.parcelKey,
      town: parcel.town,
      municipality: parcel.municipality,
      province: parcel.province,
    },
  };
}

function pointInRing(lng: number, lat: number, ring: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersects = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function pointInGeometry(lng: number, lat: number, geometry: Geometry | null): boolean {
  if (!geometry) return false;
  if (geometry.type === "Polygon") {
    const [outer, ...holes] = geometry.coordinates;
    return (
      !!outer && pointInRing(lng, lat, outer) && !holes.some((ring) => pointInRing(lng, lat, ring))
    );
  }
  if (geometry.type === "MultiPolygon") {
    return geometry.coordinates.some(([outer, ...holes]) => {
      return (
        !!outer &&
        pointInRing(lng, lat, outer) &&
        !holes.some((ring) => pointInRing(lng, lat, ring))
      );
    });
  }
  return false;
}

function pointToSegmentDistanceMeters(
  lng: number,
  lat: number,
  start: Position,
  end: Position,
): number {
  const metersPerDegreeLat = 111_320;
  const metersPerDegreeLng = metersPerDegreeLat * Math.cos((lat * Math.PI) / 180);
  const px = lng * metersPerDegreeLng;
  const py = lat * metersPerDegreeLat;
  const ax = start[0] * metersPerDegreeLng;
  const ay = start[1] * metersPerDegreeLat;
  const bx = end[0] * metersPerDegreeLng;
  const by = end[1] * metersPerDegreeLat;
  const dx = bx - ax;
  const dy = by - ay;
  if (dx === 0 && dy === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function ringDistanceMeters(lng: number, lat: number, ring: Position[]): number {
  if (ring.length < 2) return Number.POSITIVE_INFINITY;
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < ring.length - 1; i += 1) {
    best = Math.min(best, pointToSegmentDistanceMeters(lng, lat, ring[i], ring[i + 1]));
  }
  return best;
}

function distanceToGeometryMeters(lng: number, lat: number, geometry: Geometry | null): number {
  if (!geometry) return Number.POSITIVE_INFINITY;
  if (pointInGeometry(lng, lat, geometry)) return 0;
  if (geometry.type === "Polygon") {
    return Math.min(...geometry.coordinates.map((ring) => ringDistanceMeters(lng, lat, ring)));
  }
  if (geometry.type === "MultiPolygon") {
    return Math.min(
      ...geometry.coordinates.flatMap((polygon) =>
        polygon.map((ring) => ringDistanceMeters(lng, lat, ring)),
      ),
    );
  }
  return Number.POSITIVE_INFINITY;
}

export function searchByCoordinate(
  lat: number,
  lng: number,
  parcelFeatures: IndexedOfficialParcel[] | OfficialParcelFeature[],
): PropertySearchResult | null {
  const parcels =
    parcelFeatures.length > 0 && "sourceLabel" in parcelFeatures[0]
      ? (parcelFeatures as IndexedOfficialParcel[])
      : buildOfficialParcelIndex(parcelFeatures as OfficialParcelFeature[]);
  // API callers pass lat/lng for readability; GeoJSON/Turf-style checks use [lng, lat].
  const containing = parcels.filter(
    (p) => p.layer === "csg-parcels" && pointInGeometry(lng, lat, p.geometry),
  );
  if (containing.length > 1) return null;
  const exactMatch = containing[0];
  if (exactMatch) {
    return buildPropertySearchResult(
      exactMatch,
      "Coordinate falls inside this rendered official parcel",
      "address_inside_official_parcel",
    );
  }

  const nearest = parcels
    .filter((p) => p.layer === "csg-parcels")
    .map((parcel) => ({
      parcel,
      distanceMeters: distanceToGeometryMeters(lng, lat, parcel.geometry),
    }))
    .filter((candidate) => Number.isFinite(candidate.distanceMeters))
    .sort((a, b) => a.distanceMeters - b.distanceMeters)[0];

  if (!nearest || nearest.distanceMeters > 50) return null;
  return {
    ...buildPropertySearchResult(
      nearest.parcel,
      `Nearest official parcel outline is ${Math.round(nearest.distanceMeters)}m from this address point`,
      "likely_nearby_parcel",
    ),
    distanceMeters: nearest.distanceMeters,
  };
}

export function searchOfficialParcels(
  query: string,
  parcelIndex: IndexedOfficialParcel[],
  options: OfficialParcelSearchOptions = {},
): PropertySearchResult[] {
  const parsed = parsePropertyQuery(query);
  if (!parsed.normalized) return [];
  if (parsed.coordinate) {
    const coordinateMatch = searchByCoordinate(
      parsed.coordinate.lat,
      parsed.coordinate.lng,
      parcelIndex,
    );
    return coordinateMatch?.confidence === "address_inside_official_parcel"
      ? [coordinateMatch]
      : [];
  }
  const candidates = parcelIndex
    .map((parcel) => scoreParcel(parcel, parsed, options))
    .filter((candidate): candidate is Candidate => Boolean(candidate));
  const ranked = rankParcelCandidates(candidates, parsed);
  if (parsed.erfNumber && parsed.portion !== undefined) {
    const areaExactMatches = ranked.filter(
      (candidate) => candidate.confidence === "exact_official_match",
    );
    if (areaExactMatches.length > 1) {
      for (const candidate of ranked) {
        if (candidate.confidence === "exact_official_match") {
          candidate.confidence = "likely_nearby_parcel";
          candidate.exactMatchBasis = undefined;
        }
      }
    }
  }
  return ranked.map((candidate) =>
    buildPropertySearchResult(
      candidate.parcel,
      candidate.matchReason,
      candidate.confidence,
      candidate.exactMatchBasis,
    ),
  );
}

function confidenceRank(confidence: PropertySearchConfidence): number {
  switch (confidence) {
    case "exact_official_match":
      return 4;
    case "address_inside_official_parcel":
      return 3;
    case "likely_nearby_parcel":
      return 2;
    case "address_only":
      return 1;
    case "no_match":
      return 0;
  }
}

export function mergeOfficialParcelSearchResults(
  query: string,
  resultGroups: PropertySearchResult[][],
): PropertySearchResult[] {
  const combined = resultGroups.flat();
  // A group with two possible matches may already have downgraded both.
  // Recheck all locations before deduplicating against a singleton local hit.
  const parsed = parsePropertyQuery(query);
  const areaIds = new Set(
    combined
      .filter(
        (r) =>
          r.exactMatchBasis === "erf_portion_area" ||
          (r.parcel &&
            parsed.erfNumber &&
            parsed.portion !== undefined &&
            parsed.erfNumber === r.parcel.erf &&
            parsed.portion === r.parcel.portion &&
            hasCompatibleAreaContext(r.parcel, parsed.areaText)),
      )
      .map((r) => r.id),
  );
  const deduplicated = new Map<string, PropertySearchResult>();

  for (const result of combined) {
    const resolved =
      areaIds.size > 1 && result.exactMatchBasis === "erf_portion_area"
        ? {
            ...result,
            confidence: "likely_nearby_parcel" as const,
            exactMatchBasis: undefined,
          }
        : result;
    const current = deduplicated.get(resolved.id);
    if (!current || confidenceRank(resolved.confidence) > confidenceRank(current.confidence)) {
      deduplicated.set(resolved.id, resolved);
    }
  }

  return [...deduplicated.values()].sort(
    (a, b) => confidenceRank(b.confidence) - confidenceRank(a.confidence),
  );
}
