import { buildSgDocumentUrl } from "@/lib/research/sgDocument";
import type { NormalizedOfficialParcel } from "@/lib/parcels/officialParcelId";

const service = "https://services6.arcgis.com/nyYfO9SxHU2ChQd9/arcgis/rest/services";
export const capeTownOpenData = "https://odp-cctegis.opendata.arcgis.com/";
export const capeTownTerms =
  "https://www.capetown.gov.za/general/city-of-cape-town-open-data-terms-of-use/";
const datasets = {
  address: {
    url: service + "/Property/FeatureServer/0/query",
    item: "https://www.arcgis.com/home/item.html?id=7c59bb7a1b724d11a70d3db591233df1",
    fields:
      "SG26_CODE,ADR_NO,ADR_NO_SFX,STR_NAME,LU_STR_NAME_TYPE,OFC_SBRB_NAME,WARD_NAME,LU_LGL_STS_DSCR",
  },
  zoning: {
    url: service + "/Zoning/FeatureServer/0/query",
    item: "https://www.arcgis.com/home/item.html?id=f9fa900cf08d4036a5a8f033a14ff8a0",
    fields: "SG26_CODE,INT_ZONE_CODE,INT_ZONE_DESC",
  },
  valuation: {
    url: service + "/Valuations_Suburbs_for_2022_and_2025/FeatureServer/0/query",
    item: "https://www.arcgis.com/home/item.html?id=a4c2a0c4bff74874b1c0e6105c50b516",
    fields: "OFFICIAL_SUBURB,NUM_RES_PROP,MED_LAND_EXTENT_m2,GV2022_VAL,GV2025_VAL",
  },
} as const;
type Dataset = keyof typeof datasets;
type Row = Record<string, unknown>;
export type MunicipalLookup = {
  status: "found" | "missing" | "unavailable" | "conflicting";
  values: string[];
  source: string;
  retrievedAt: string;
};
export type MunicipalPropertyContext = {
  address: MunicipalLookup;
  zoning: MunicipalLookup;
  legalStatus: MunicipalLookup;
  ward: MunicipalLookup;
  suburbValuation: MunicipalLookup;
  planningContext?: { heritage: MunicipalLookup; environmental: MunicipalLookup };
};

const planningLayers = {
  heritage: {
    layer: "ODP_SPLIT_3/FeatureServer/0",
    item: "762b9d72e2db4c5a826f9483b6eca9e1",
    fields: "LU_NHRA_STS,SITE_NAME",
  },
  environmental: {
    layer: "ODP_SPLIT_11/FeatureServer/18",
    item: "eccc5785df894de3868dfba82fbf7013",
    fields: "NAME,DSCR",
  },
} as const;

export function capeTownSg26(parcel: NormalizedOfficialParcel): string | null {
  if (parcel.source !== "csg" || parcel.rawProperties?.propertyatlas_test_geometry) return null;
  const lpi = parcel.lpi?.trim().toUpperCase();
  if (!lpi || !/^C\d{20}$/.test(lpi) || parcel.id.toLowerCase() !== "csg:lpi:" + lpi.toLowerCase())
    return null;
  if (
    !buildSgDocumentUrl({
      parcelId: parcel.id,
      lpi,
      parcelKey: parcel.parcelKey,
      erfNumber: parcel.erfNumber,
      portion: parcel.portion,
      province: parcel.province,
    }).shown
  )
    return null;
  const municipality = parcel.municipality?.toLowerCase() ?? "";
  const point = parcel.coordinates;
  // A bounding rectangle is only a request limiter. Exact cadastral identity,
  // not proximity, determines whether a returned record belongs to this parcel.
  const nearCapeTown =
    point && point.lng >= 18.25 && point.lng <= 19.1 && point.lat >= -34.4 && point.lat <= -33.4;
  if (!municipality.includes("cape town") && !nearCapeTown) return null;
  // The open-data full-title cadastral tables use SG21 plus five zero digits.
  // Never infer a sectional-title unit from the parent parcel.
  return lpi + "00000";
}

function value(raw: unknown): string {
  return typeof raw === "string" || (typeof raw === "number" && Number.isFinite(raw))
    ? String(raw).trim().slice(0, 250)
    : "";
}

export async function retrieveCapeTownContext(
  code: string,
  signal: AbortSignal,
  fetcher = fetch,
  point?: NormalizedOfficialParcel["coordinates"],
): Promise<MunicipalPropertyContext> {
  if (!/^C\d{25}$/.test(code)) throw new Error("Invalid cadastral identifier");
  async function rows(
    dataset: Dataset,
    field = "SG26_CODE",
    identifier = code,
  ): Promise<Row[] | null> {
    const config = datasets[dataset];
    const params = new URLSearchParams({
      where: field + "='" + identifier.replace(/'/g, "''") + "'",
      outFields: config.fields,
      returnGeometry: "false",
      resultRecordCount: "20",
      f: "json",
    });
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) cancel();
    const timeout = setTimeout(cancel, 9000);
    try {
      const response = await fetcher(config.url + "?" + params, {
        signal: controller.signal,
        credentials: "omit",
      });
      if (!response.ok) return null;
      const body = await response.json();
      if (
        body.error ||
        body.exceededTransferLimit ||
        !Array.isArray(body.features) ||
        body.features.length >= 20
      )
        return null;
      const results = body.features.map((f: { attributes?: Row }) => f?.attributes);
      if (results.some((row: Row | undefined) => !row || row[field] !== identifier)) return null;
      return results;
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
    }
  }
  const [addresses, zones] = await Promise.all([rows("address"), rows("zoning")]);
  async function planningLayer(key: keyof typeof planningLayers): Promise<MunicipalLookup> {
    const config = planningLayers[key];
    const result: MunicipalLookup = {
      status: "unavailable",
      values: [],
      source: "https://www.arcgis.com/home/item.html?id=" + config.item,
      retrievedAt: new Date().toISOString(),
    };
    if (!point || signal.aborted) return result;
    const params = new URLSearchParams({
      f: "json",
      where: "1=1",
      geometry: point.lng + "," + point.lat,
      geometryType: "esriGeometryPoint",
      inSR: "4326",
      spatialRel: "esriSpatialRelIntersects",
      outFields: config.fields,
      returnGeometry: "false",
      resultRecordCount: "20",
    });
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener("abort", cancel, { once: true });
    const timeout = setTimeout(cancel, 9000);
    try {
      const response = await fetcher(
        "https://citymaps.capetown.gov.za/agsext/rest/services/Theme_Based/" +
          config.layer +
          "/query?" +
          params,
        { signal: controller.signal, credentials: "omit" },
      );
      if (!response.ok) return result;
      const body = await response.json();
      if (
        body.error ||
        body.exceededTransferLimit ||
        !Array.isArray(body.features) ||
        body.features.length >= 20
      )
        return result;
      const records = body.features.map((feature: { attributes?: Row }) => feature?.attributes);
      if (records.some((row: Row | undefined) => !row || typeof row !== "object")) return result;
      const values = [
        ...new Set<string>(
          records.map((row: Row) =>
            config.fields
              .split(",")
              .map((field) => value(row[field]))
              .filter(Boolean)
              .join(" · "),
          ),
        ),
      ];
      if (values.includes("")) return result;
      return { ...result, status: values.length ? "found" : "missing", values };
    } catch {
      return result;
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
    }
  }
  // Only check the location after a municipal record has matched the full cadastral identifier.
  // The selected point is approximate; intersecting a layer cannot establish parcel-wide coverage.
  const planning =
    point &&
    Number.isFinite(point.lng) &&
    Number.isFinite(point.lat) &&
    point.lng >= 18.25 &&
    point.lng <= 19.1 &&
    point.lat >= -34.4 &&
    point.lat <= -33.4 &&
    (addresses?.length || zones?.length) &&
    !signal.aborted
      ? Promise.all([planningLayer("heritage"), planningLayer("environmental")])
      : null;
  const retrievedAt = new Date().toISOString();
  function result(
    dataset: Dataset,
    records: Row[] | null,
    format: (row: Row) => string,
  ): MunicipalLookup {
    const values = [...new Set((records ?? []).map(format).filter(Boolean))];
    const incomplete = records?.some((row) => !format(row)) ?? false;
    return {
      status:
        records === null
          ? "unavailable"
          : values.length > 1 || (values.length && incomplete)
            ? "conflicting"
            : values.length
              ? "found"
              : "missing",
      values,
      source: datasets[dataset].item,
      retrievedAt,
    };
  }
  const suburb = result("address", addresses, (row) => value(row.OFC_SBRB_NAME));
  let suburbValuation: MunicipalLookup = {
    ...suburb,
    values: [],
    source: datasets.valuation.item,
  };
  if (suburb.status === "found" && !signal.aborted) {
    const records = await rows("valuation", "OFFICIAL_SUBURB", suburb.values[0]);
    const currency = new Intl.NumberFormat("en-ZA", {
      style: "currency",
      currency: "ZAR",
      maximumFractionDigits: 0,
    });
    suburbValuation = result("valuation", records, (row) => {
      const {
        NUM_RES_PROP: count,
        MED_LAND_EXTENT_m2: area,
        GV2022_VAL: y2022,
        GV2025_VAL: y2025,
      } = row;
      if (
        ![count, area, y2022, y2025].every(
          (n) => typeof n === "number" && Number.isFinite(n) && n > 0,
        )
      )
        return "";
      if (!Number.isSafeInteger(count)) return "";
      return [
        suburb.values[0] +
          " · " +
          Number(count).toLocaleString("en-ZA") +
          " residential properties",
        "Median 2025 municipal valuation: " + currency.format(Number(y2025)),
        "Median 2022 municipal valuation: " + currency.format(Number(y2022)),
        "Median land area: " + Number(area).toLocaleString("en-ZA") + " m²",
      ].join("\n");
    });
    if (records && records.length > 1) suburbValuation.status = "conflicting";
    suburbValuation.retrievedAt = new Date().toISOString();
  }
  const planningResults = planning ? await planning : null;
  return {
    address: result("address", addresses, (row) =>
      value(row.STR_NAME) && /^[1-9]\d*$/.test(value(row.ADR_NO))
        ? [
            [value(row.ADR_NO), value(row.ADR_NO_SFX)].join("").trim(),
            value(row.STR_NAME),
            value(row.LU_STR_NAME_TYPE),
            value(row.OFC_SBRB_NAME),
          ]
            .filter(Boolean)
            .join(" ")
        : "",
    ),
    zoning: result("zoning", zones, (row) =>
      [value(row.INT_ZONE_CODE), value(row.INT_ZONE_DESC)].filter(Boolean).join(" · "),
    ),
    legalStatus: result("address", addresses, (row) => value(row.LU_LGL_STS_DSCR)),
    ward: result("address", addresses, (row) => value(row.WARD_NAME)),
    suburbValuation,
    ...(planningResults
      ? { planningContext: { heritage: planningResults[0], environmental: planningResults[1] } }
      : {}),
  };
}
