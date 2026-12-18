import type { IndexedOfficialParcel } from "@/lib/search/officialParcelIndex";
import { isValidParcelRing } from "@/lib/sitePotential/parcelRing";
import {
  projectRingToLocalMetres,
  polygonAreaM2,
  type LocalPoint,
} from "@/lib/sitePotential/buildEnvelope";

function crosses(a: LocalPoint, b: LocalPoint, c: LocalPoint, d: LocalPoint) {
  const side = (p: LocalPoint, q: LocalPoint, r: LocalPoint) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const overlap = (a: number, b: number, c: number, d: number) =>
    Math.max(Math.min(a, b), Math.min(c, d)) <= Math.min(Math.max(a, b), Math.max(c, d));
  return (
    overlap(a.x, b.x, c.x, d.x) &&
    overlap(a.y, b.y, c.y, d.y) &&
    side(a, b, c) * side(a, b, d) <= 0 &&
    side(c, d, a) * side(c, d, b) <= 0
  );
}
// Only original CSG search features. Never a map tile, zoning overlay, address pin or bounding box.
export function outlineFor(parcel: IndexedOfficialParcel) {
  const g = parcel.geometry;
  if (
    parcel.properties.propertyatlas_test_geometry ||
    parcel.properties.propertyatlas_fallback === "test" ||
    parcel.layer !== "csg-parcels" ||
    (!parcel.lpi && !parcel.parcelKey) ||
    g?.type !== "Polygon" ||
    g.coordinates.length !== 1
  )
    return null;
  const shape = outlineFromRing(g.coordinates[0]);
  return shape?.measurable ? shape : null;
}

export function outlineFromRing(ring: unknown) {
  if (
    !isValidParcelRing(ring) ||
    ring.length < 4 ||
    ring.length > 33 ||
    ring[0].join() !== ring.at(-1)?.join() ||
    ring.some(([x, y]) => x < 16 || x > 33 || y < -35 || y > -22)
  )
    return null;
  const points = projectRingToLocalMetres(ring);
  const n = points.length;
  if (n !== ring.length - 1 || new Set(ring.map((p) => p.join())).size !== n) return null;
  const lines = points.map((p, i) => ({ p, q: points[(i + 1) % n] }));
  for (const [i, { p, q }] of lines.entries()) {
    if (
      lines.some(
        ({ p: r, q: s }, j) => j > i + 1 && !(i === 0 && j === n - 1) && crosses(p, q, r, s),
      )
    )
      return null;
  }
  const lengths = lines.map(({ p, q }) => Math.hypot(p.x - q.x, p.y - q.y));
  const area = polygonAreaM2(points);
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const left = Math.min(...xs),
    top = Math.min(...ys),
    width = Math.max(...xs) - left,
    height = Math.max(...ys) - top;
  if (area < 1 || Math.min(...lengths) <= 0 || Math.max(width, height) > 2000) return null;
  const scale = Math.min(220 / width, 124 / height);
  return {
    area,
    // A very short map edge may be a genuine vertex. Keep it in the drawing,
    // but do not offer individual measurements in that case.
    measurable: Math.min(...lengths) >= 0.5,
    edges: ring.slice(1).map((b, i) => [ring[i].join(","), b.join(",")].sort().join("|")),
    lengths,
    scale,
    xy: points.map((p) => ({
      x: 150 + (p.x - left - width / 2) * scale,
      y: 84 + (p.y - top - height / 2) * scale,
    })),
  };
}

export type ComparisonOutline = NonNullable<ReturnType<typeof outlineFromRing>>;
export function shareMappedEdge(a?: ComparisonOutline | null, b?: ComparisonOutline | null) {
  if (
    !a ||
    !b ||
    (a.edges.length === b.edges.length && a.edges.every((edge) => b.edges.includes(edge)))
  )
    return false;
  return a.edges.some((edge, i) => a.lengths[i] >= 1 && b.edges.includes(edge));
}
