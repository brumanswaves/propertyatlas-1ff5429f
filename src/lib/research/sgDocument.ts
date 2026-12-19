// Best-effort builder for a CSG (Chief Surveyor-General) document-list URL.
//
// Pattern (validated by the user):
//   https://csg.dlrrd.gov.za/esio/listdocument.jsp
//     ?office=SGCTN&Noffice=8
//     &regDivision={regDivision}      // 8-char registration division code (e.g. C0340014)
//     &Erf={paddedErf}                // 8 digits, left-padded with 0
//     &Portion={paddedPortion}        // 5 digits, left-padded with 0
//     &FarmName=
//
// The list is a search, never proof that a file matches. Only use the existing
// Cape route for C divisions. Other regions retain the national viewer.

import { CSG_VIEWER_URL, SG_DOCUMENT_BASE } from "@/lib/external-urls";

export interface SgDocumentInput {
  parcelId?: string | null;
  lpi?: string | null;
  parcelKey?: string | null;
  erfNumber?: string | number | null;
  portion?: string | number | null;
  province?: string | null;
  majorRegion?: string | null;
  minorRegion?: string | null;
  /** Optional registration division code if the caller already has it. */
  regDivision?: string | null;
}

export interface SgDocumentResult {
  shown: boolean;
  reference?: { division: string; erf: string; portion: string; lpi: string };
  url: string;
  fallbackUrl: string;
  reason: string;
  fieldsUsed: Record<string, string | number | null | undefined>;
}

// Keep the 8 + 8 + 5 boundaries intact. Never infer portion zero from a missing field.
function normalize(value: string | number | null | undefined) {
  return String(value ?? "")
    .trim()
    .toUpperCase();
}

function padded(value: string, width: number) {
  return /^\d+$/.test(value) && value.length <= width ? value.padStart(width, "0") : null;
}

export function buildSgDocumentUrl(input: SgDocumentInput): SgDocumentResult {
  const fieldsUsed = {
    parcelId: input.parcelId ?? null,
    lpi: input.lpi ?? null,
    parcelKey: input.parcelKey ?? null,
    erfNumber: input.erfNumber ?? null,
    portion: input.portion ?? null,
    province: input.province ?? null,
    majorRegion: input.majorRegion ?? null,
    minorRegion: input.minorRegion ?? null,
    regDivision: input.regDivision ?? null,
  };

  const fallback = (reason: string): SgDocumentResult => ({
    shown: false,
    url: "",
    fallbackUrl: CSG_VIEWER_URL,
    fieldsUsed,
    reason,
  });
  const canonical = normalize(input.parcelId).match(/^CSG:LPI:(.*)$/)?.[1];
  const given = normalize(input.lpi);
  if (canonical != null && (!canonical || (given && given !== canonical))) {
    return fallback(
      "The selected plot and land identifier disagree. Check the plot in the viewer.",
    );
  }
  const lpi = given || canonical || "";
  const key = normalize(input.parcelKey);
  const fromKey = key.match(/^(?:E\d{3}([A-Z]\d{20})\d|([A-Z]\d{20}))$/);
  const keyLpi = fromKey?.[1] ?? fromKey?.[2];
  if ((lpi && !/^[A-Z]\d{20}$/.test(lpi)) || (/^E\d{3}[A-Z]/.test(key) && !keyLpi))
    return fallback(
      "Check the parcel number in the viewer. The recorded identifier is incomplete.",
    );
  if (lpi && keyLpi && lpi !== keyLpi)
    return fallback("The parcel key and land identifier disagree. Check the plot in the viewer.");
  const id = lpi || keyLpi;
  const region = normalize(input.regDivision);
  const minor = normalize(input.minorRegion);
  const regionCode = /^[A-Z]\d{7}$/.test(minor) ? minor : "";
  const regDivision = id?.slice(0, 8) || region || regionCode;
  const erf = normalize(input.erfNumber);
  const portion = normalize(input.portion);
  const paddedErf = erf ? padded(erf, 8) : id?.slice(8, 16);
  const paddedPortion = portion ? padded(portion, 5) : id?.slice(16);
  if (!/^[A-Z]\d{7}$/.test(regDivision) || !paddedErf || !Number(paddedErf) || !paddedPortion)
    return fallback("Check the registration division, erf number and portion in the viewer.");
  if (
    (region && region !== regDivision) ||
    (regionCode && regionCode !== regDivision) ||
    (id && id !== regDivision + paddedErf + paddedPortion)
  )
    return fallback("The recorded plot details disagree. Check the erf and portion in the viewer.");
  const reference = {
    division: regDivision,
    erf: String(Number(paddedErf)),
    portion: String(Number(paddedPortion)),
    lpi: regDivision + paddedErf + paddedPortion,
  };
  if (!regDivision.startsWith("C"))
    return { ...fallback("Use the national viewer for this registration division."), reference };

  const url =
    `${SG_DOCUMENT_BASE}?office=SGCTN&Noffice=8` +
    `&regDivision=${encodeURIComponent(regDivision)}` +
    `&Erf=${paddedErf}` +
    `&Portion=${paddedPortion}` +
    `&FarmName=`;

  return {
    shown: true,
    reference,
    url,
    fallbackUrl: CSG_VIEWER_URL,
    reason: "Built from registration division + padded erf/portion.",
    fieldsUsed,
  };
}
