import {
  buildSelectedOfficialParcelId,
  extractOfficialFeatureIdentity,
} from "../parcels/officialParcelId";
import {
  indexOfficialFeature,
  type OfficialParcelFeature,
  type IndexedOfficialParcel,
} from "./officialParcelIndex";
import { pointInGeometry, ringDistanceMeters } from "./propertySearch";

export type PlotPick =
  | { kind: "plot"; parcel: IndexedOfficialParcel; point: [number, number] }
  | { kind: "unclear" | "outside" };

// Rendered geometry is clipped into tiles. Require the actual tap inside a
// single original polygon, with the same identity as every rendered fragment.
// Neither the GPS fix nor the closest parcel is a selection.
export function plotAtTap(
  originals: OfficialParcelFeature[],
  hits: Record<string, unknown>[],
  point: [number, number],
): PlotPick {
  const [x, y] = point;
  if (!hits.length) return { kind: "outside" };
  const unclear = { kind: "unclear" } as const;
  const matches = originals.filter(
    ({ layer, feature }) => layer === "csg-parcels" && pointInGeometry(x, y, feature.geometry),
  );
  if (matches.length !== 1) return unclear;
  const { feature, layer } = matches[0];
  const g = feature.geometry;
  if (!g || (g.type !== "Polygon" && g.type !== "MultiPolygon")) return unclear;
  const rings = g.type === "Polygon" ? g.coordinates : g.coordinates.flat();
  if (
    rings.some(
      (r) =>
        r.length < 4 ||
        r[0][0] !== r.at(-1)?.[0] ||
        r[0][1] !== r.at(-1)?.[1] ||
        !r.every(([a, b]) => Number.isFinite(a) && Number.isFinite(b)) ||
        ringDistanceMeters(x, y, r) < 0.75,
    )
  )
    return unclear;
  const parcel = indexOfficialFeature(layer, feature);
  if (
    parcel.properties.propertyatlas_test_geometry ||
    !parcel.erf ||
    !(parcel.lpi || parcel.parcelKey) ||
    buildSelectedOfficialParcelId({ layer, properties: parcel.properties, lngLat: point }) !==
      parcel.id
  )
    return unclear;
  for (const properties of hits) {
    const id = extractOfficialFeatureIdentity(layer, properties);
    if (
      properties.propertyatlas_test_geometry ||
      id.erfNumber !== parcel.erf ||
      id.portion !== (parcel.portion ?? null) ||
      id.lpi !== (parcel.lpi ?? null) ||
      id.parcelKey !== (parcel.parcelKey ?? null)
    )
      return unclear;
  }
  return { kind: "plot", parcel, point };
}
