import { outlineFromRing, type ComparisonOutline } from "@/lib/search/parcelOutline";
// Public Kouga GIS leads only. Keep the field lists narrow because the property
// service also contains unrelated private information. Never request full records.
const root = "https://services6.arcgis.com/HrQQGPZkIr5BuMyY/arcgis/rest/services/";
export function kougaCode(
  id?: string,
  portion?: string | number | null,
  erf?: string | number | null,
) {
  const match = /^csg:lpi:((C0340014|C0340003)(\d{8})(\d{5}))$/i.exec(id ?? "");
  if (
    !match ||
    !Number(match[3]) ||
    (portion != null && (!/^\d+$/.test(String(portion)) || Number(portion) !== Number(match[4]))) ||
    (erf != null && (!/^\d+$/.test(String(erf)) || Number(erf) !== Number(match[3])))
  )
    return null;
  return match[1].toUpperCase();
}
type Fields = Record<string, unknown>;
export interface KougaLead {
  outline?: ComparisonOutline | null;
  mapArea?: number;
  addresses: string[];
  zone: string | null;
  flagged: boolean;
  extent: number | null;
  addressUnavailable: boolean;
}
function label(v: unknown) {
  return typeof v === "string" && /^[\p{L}\p{N}][\p{L}\p{N} .,/()&'-]{0,72}$/u.test(v.trim())
    ? v.trim()
    : null;
}
function street(no: unknown, name: unknown) {
  const n = label(no),
    s = label(name);
  return n && s && /^\d+[a-z]?$/i.test(n) ? (n + " " + s).toUpperCase().replace(/\s+/g, " ") : null;
}
function records(data: unknown, limit: number): Fields[] {
  const result = data as {
    error?: unknown;
    exceededTransferLimit?: boolean;
    features?: { attributes?: Fields }[];
  };
  if (
    !result ||
    result.error ||
    result.exceededTransferLimit ||
    !Array.isArray(result.features) ||
    result.features.length > limit
  )
    throw Error("Incomplete municipal response");
  return result.features.map((f) => {
    if (!f?.attributes || typeof f.attributes !== "object") throw Error("Incomplete feature");
    return f.attributes;
  });
}
async function read(
  layer: string,
  fields: string,
  where: string,
  signal: AbortSignal,
  distinct = false,
) {
  const limit = distinct ? 16 : 6;
  const params = new URLSearchParams({
    f: "json",
    where,
    outFields: fields,
    returnGeometry: "false",
    resultRecordCount: String(limit),
  });
  if (distinct) params.set("returnDistinctValues", "true");
  return records(await getLayer(layer, params, signal), limit);
}
async function getLayer(layer: string, params: URLSearchParams, signal: AbortSignal) {
  const res = await fetch(root + layer + "/query?" + params, {
    signal,
    credentials: "omit",
    cache: "no-store",
    referrerPolicy: "no-referrer",
    redirect: "error",
  });
  if (!res.ok) throw Error("Kouga unavailable");
  return res.json();
}
async function missingShapes(list: string, signal: AbortSignal) {
  const data = await getLayer(
    "Kouga_SG_Properties/FeatureServer/32",
    new URLSearchParams({
      f: "geojson",
      where: "ID IN " + list,
      outFields: "ID,PORTION,PARCEL_NO,GEOM_AREA",
      returnGeometry: "true",
      outSR: "4326",
      resultRecordCount: "4",
    }),
    signal,
  );
  if (
    data?.error ||
    data?.exceededTransferLimit ||
    data?.properties?.exceededTransferLimit ||
    !Array.isArray(data?.features) ||
    data.features.length > 4
  )
    return [];
  return data.features as Array<{
    properties?: Fields;
    geometry?: { type?: string; coordinates?: unknown[] };
  }>;
}
export async function checkKouga(codes: string[], signal: AbortSignal, wantShapes = false) {
  if (
    codes.length < 1 ||
    codes.length > 2 ||
    new Set(codes).size !== codes.length ||
    codes.some((code) => typeof code !== "string" || kougaCode("csg:lpi:" + code) !== code)
  )
    throw Error("Unsupported code");
  const list = "('" + codes.join("','") + "')";
  const where = codes
    .map(
      (code) =>
        "(allotmntno='" +
        code.slice(0, 8) +
        "' AND standno='" +
        code.slice(8, 16) +
        "' AND portionno='" +
        code.slice(16) +
        "')",
    )
    .join(" OR ");
  const [parcels, streets, shapes] = await Promise.all([
    read(
      "Land_Parcel_Property_Report_Developed/FeatureServer/0",
      "F0SGNumber,F2ErfFarmNu,F3Portion,F11ExtentSQ,UDZoning,UDSplitZn,UDIssue,SG_NUMBER,STREET,STREET_NO",
      "SG_NUMBER IN " + list + " OR F0SGNumber IN " + list,
      signal,
    ),
    read(
      "Street_Number_Address_280623/FeatureServer/12",
      "allotmntno,standno,portionno,streetno,streetname",
      where,
      signal,
      true,
    ).catch(() => null),
    wantShapes ? missingShapes(list, signal).catch(() => []) : [],
  ]);
  signal.throwIfAborted();
  const found: Record<string, KougaLead> = {};
  for (const code of codes) {
    const matches = parcels.filter((p) => p.SG_NUMBER === code || p.F0SGNumber === code);
    const p = matches[0];
    if (
      matches.length !== 1 ||
      p.SG_NUMBER !== code ||
      p.F0SGNumber !== code ||
      p.F2ErfFarmNu !== Number(code.slice(8, 16)) ||
      p.F3Portion !== Number(code.slice(16))
    )
      continue;
    const risk = p.UDSplitZn !== 0 || p.UDIssue !== 0;
    const names = [
      street(p.STREET_NO, p.STREET),
      ...(streets ?? [])
        .filter(
          (s) =>
            s.allotmntno === code.slice(0, 8) &&
            s.standno === code.slice(8, 16) &&
            s.portionno === code.slice(16),
        )
        .map((s) => street(s.streetno, s.streetname)),
    ];
    const geos = shapes.filter((f) => f?.properties?.ID === code);
    const g = geos[0]?.geometry,
      props = geos[0]?.properties;
    const mapArea =
      geos.length === 1 &&
      props?.PORTION === p.F3Portion &&
      props?.PARCEL_NO === p.F2ErfFarmNu &&
      typeof props?.GEOM_AREA === "number" &&
      Number.isFinite(props.GEOM_AREA) &&
      props.GEOM_AREA > 0
        ? props.GEOM_AREA
        : undefined;
    const shape =
      mapArea && g?.type === "Polygon" && Array.isArray(g.coordinates) && g.coordinates.length === 1
        ? outlineFromRing(g.coordinates[0])
        : null;
    found[code] = {
      mapArea,
      outline: shape && mapArea && Math.abs(shape.area - mapArea) <= mapArea * 0.05 ? shape : null,
      addresses: [...new Set(names.filter((s): s is string => !!s))],
      addressUnavailable: !streets,
      flagged: risk,
      zone: risk ? null : label(p.UDZoning),
      extent:
        typeof p.F11ExtentSQ === "number" && Number.isFinite(p.F11ExtentSQ) && p.F11ExtentSQ > 0
          ? p.F11ExtentSQ
          : null,
    };
  }
  return found;
}
export function extentDiffers(size: number | null, lead?: KougaLead) {
  // The source field is not a survey. Treat a numeric discrepancy as a reason to check.
  return (
    size != null &&
    [lead?.extent, lead?.mapArea].some(
      (value) => value != null && Math.round(size * 100) !== Math.round(value * 100),
    )
  );
}
