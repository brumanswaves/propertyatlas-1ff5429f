import { supabase } from "@/integrations/supabase/client";
import {
  propertySession,
  readPropertyWithSession,
  rejectedPropertySession,
  PropertySessionError,
} from "./propertySession";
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
  const exists = async () => {
    const read = await readPropertyWithSession(client.auth, owner, signal, (access) =>
      client
        .from("saved_properties")
        .select("user_id,parcel_id")
        .eq("user_id", owner)
        .eq("parcel_id", parcel.id)
        .setHeader("Authorization", "Bearer " + access)
        .abortSignal(signal),
    );
    if (read.error || !Array.isArray(read.data)) throw new Error("Bookmark read failed.");
    if (!read.data.length) return false;
    if (
      read.data.length !== 1 ||
      read.data[0].user_id !== owner ||
      read.data[0].parcel_id !== parcel.id
    )
      throw new Error("Bookmark identity mismatch.");
    return true;
  };
  if (await exists()) return "existing";
  const current = await propertySession(client.auth, owner, signal);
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
    .setHeader("Authorization", "Bearer " + current)
    .abortSignal(signal);
  if (rejectedPropertySession(result.error)) throw new PropertySessionError();
  if (result.error || !Array.isArray(result.data)) throw new Error("Save unconfirmed.");
  const rows = result.data;
  if (!rows.length && (await exists())) return "existing";
  await propertySession(client.auth, owner, signal);
  if (rows.length !== 1 || rows[0]?.user_id !== owner || rows[0]?.parcel_id !== parcel.id)
    throw new Error("Bookmark identity mismatch.");
  return "saved";
}
