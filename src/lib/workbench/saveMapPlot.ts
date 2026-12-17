import { supabase } from "@/integrations/supabase/client";
import { CANONICAL_AREA_KEYS, toValidAreaM2 } from "@/lib/evidence/parcelArea";
import {
  buildSelectedOfficialParcelId,
  officialFeatureMatchesSavedParcelId,
  type NormalizedOfficialParcel,
} from "@/lib/parcels/officialParcelId";
import type { IndexedOfficialParcel } from "@/lib/search/officialParcelIndex";
import { extractExteriorRing } from "@/lib/sitePotential/parcelRing";
import { toSupabaseJson } from "@/lib/supabase/json";

// A bookmark belongs to the stand. Neither the user's position nor the tap is saved.
export function mapBookmark(parcel: IndexedOfficialParcel) {
  const { id, layer, properties, geometry, centroid, erf, portion, town, municipality, province } =
    parcel;
  if (
    layer !== "csg-parcels" ||
    !erf ||
    !centroid ||
    !geometry ||
    !["Polygon", "MultiPolygon"].includes(geometry.type) ||
    properties.propertyatlas_test_geometry ||
    !(parcel.lpi || parcel.parcelKey) ||
    !officialFeatureMatchesSavedParcelId(id, layer, properties) ||
    buildSelectedOfficialParcelId({ layer, properties, lngLat: [centroid.lng, centroid.lat] }) !==
      id
  )
    throw new Error("Select one identified parcel.");
  const imported = properties.propertyatlas_fallback === "static";
  const rawProperties: Record<string, unknown> = {};
  for (const key of CANONICAL_AREA_KEYS) {
    const value = properties[key];
    if ((typeof value === "number" || typeof value === "string") && toValidAreaM2(value) != null)
      rawProperties[key] = value;
  }
  if (imported) rawProperties.propertyatlas_fallback = "static";
  const sourceLabel = imported ? "Imported CSG outline" : "Chief Surveyor-General";
  const normalizedParcel: NormalizedOfficialParcel = {
    id,
    source: "csg",
    layer,
    sourceLabel,
    erfNumber: erf,
    portion: portion ?? null,
    lpi: parcel.lpi ?? null,
    parcelKey: parcel.parcelKey ?? null,
    coordinates: centroid,
    municipality: municipality ?? null,
    province: province ?? null,
    suburbOrArea: town ?? null,
    rawProperties,
    knownFields: [{ label: "Erf number", value: erf, source: sourceLabel }],
    missingFields: [
      "Ownership",
      "Valuation",
      "Transfers",
      "Rates and taxes",
      "Paid provider reports",
    ],
  };
  return {
    normalizedParcelId: id,
    normalizedParcel,
    sourceLayer: layer,
    provider: sourceLabel,
    displayTitle: "Erf " + erf,
    erfNumber: erf,
    portion: portion ?? null,
    lpi: parcel.lpi ?? null,
    parcelKey: parcel.parcelKey ?? null,
    town: town ?? null,
    minorRegion: town ?? null,
    municipality: municipality ?? null,
    province: province ?? null,
    lng: centroid.lng,
    lat: centroid.lat,
    // Don't flatten holes or multiple polygons into a single stand.
    ...(!imported && geometry.type === "Polygon" && geometry.coordinates.length === 1
      ? { parcelRing: extractExteriorRing(geometry) }
      : {}),
  };
}

export async function saveMapPlot(
  owner: string,
  parcel: IndexedOfficialParcel,
  signal: AbortSignal,
  client = supabase,
) {
  const data = mapBookmark(parcel);
  const session = async () => {
    signal.throwIfAborted();
    const { data, error } = await client.auth.getSession();
    signal.throwIfAborted();
    if (error || !owner || data.session?.user.id !== owner || !data.session.access_token)
      throw new Error("Account changed.");
    return data.session;
  };
  const current = await session();
  signal.throwIfAborted();
  // The account + parcel pair is unique. DO NOTHING preserves every namespace
  // of an existing investigation, including one created during this request.
  const result = await client
    .from("saved_properties")
    .upsert(
      {
        user_id: owner,
        parcel_id: parcel.id,
        user_data: toSupabaseJson(data),
      },
      { onConflict: "user_id,parcel_id", ignoreDuplicates: true },
    )
    .select("user_id,parcel_id")
    .setHeader("Authorization", "Bearer " + current.access_token)
    .abortSignal(signal);
  if (result.error || !Array.isArray(result.data)) throw new Error("Save unconfirmed.");
  let rows = result.data;
  const inserted = rows.length === 1;
  if (rows.length === 0) {
    const active = await session();
    signal.throwIfAborted();
    const read = await client
      .from("saved_properties")
      .select("user_id,parcel_id")
      .eq("user_id", owner)
      .eq("parcel_id", parcel.id)
      .setHeader("Authorization", "Bearer " + active.access_token)
      .abortSignal(signal);
    if (read.error || !read.data) throw new Error("Existing bookmark unconfirmed.");
    rows = read.data;
  }
  await session();
  if (rows.length !== 1 || rows[0]?.user_id !== owner || rows[0]?.parcel_id !== parcel.id)
    throw new Error("Bookmark identity mismatch.");
  return inserted ? "saved" : "existing";
}
