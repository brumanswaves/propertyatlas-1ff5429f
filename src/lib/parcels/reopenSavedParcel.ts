import type { OfficialFeatureSelection } from "@/components/map/MapCanvas";
import { searchOfficialPublicParcelsByIdentity } from "@/lib/providers/publicDataClient";
import { buildOfficialParcelIndex } from "@/lib/search/officialParcelIndex";
import { officialFeatureMatchesSavedParcelId } from "./officialParcelId";
import { hasParcelBoundary } from "./selectedParcelBoundary";

/** The saved identity can be resolved even when no map tiles or coordinates are available. */
export async function reopenSavedParcel(
  id: string,
  signal: AbortSignal,
  search = searchOfficialPublicParcelsByIdentity,
): Promise<OfficialFeatureSelection | null> {
  const match = /^csg:(lpi|parcel-key):([a-z0-9]+)$/i.exec(id);
  if (!match || signal.aborted) return null;
  const code = match[2].toUpperCase();
  const input = match[1].toLowerCase() === "lpi" ? { lpi: code } : { parcelKey: code };
  try {
    const result = await search({ ...input, limit: 25 }, { signal });
    if (
      signal.aborted ||
      !result.official ||
      result.fallbackUsed === "test" ||
      result.features.length >= 25
    )
      return null;
    const matches = result.features.filter(
      (feature) =>
        officialFeatureMatchesSavedParcelId(id, "csg-parcels", feature.properties) &&
        !feature.properties?.propertyatlas_test_geometry &&
        hasParcelBoundary(feature.geometry),
    );
    const unique = new Map(matches.map((feature) => [JSON.stringify(feature.geometry), feature]));
    if (unique.size !== 1) return null;
    const [parcel] = buildOfficialParcelIndex(
      [...unique.values()].map((feature) => ({ layer: "csg-parcels", feature })),
    );
    if (!parcel.centroid) return null;
    return {
      source: "Chief Surveyor-General",
      layer: "csg-parcels",
      properties: parcel.properties,
      geometry: parcel.geometry,
      lngLat: [parcel.centroid.lng, parcel.centroid.lat],
    };
  } catch {
    return null;
  }
}
