import { useEffect, useMemo, useRef, useState } from "react";
import type mapboxgl from "mapbox-gl";
import { MapPin } from "lucide-react";

const TOKEN = import.meta.env.VITE_MAPBOX_ACCESS_TOKEN as string | undefined;

type Coordinate = [number, number];

function validCoordinate(value: unknown): value is Coordinate {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === "number" &&
    Number.isFinite(value[0]) &&
    typeof value[1] === "number" &&
    Number.isFinite(value[1])
  );
}

function closeRing(ring: Coordinate[]) {
  if (!ring.length) return ring;
  const first = ring[0];
  const last = ring[ring.length - 1];
  return first[0] === last[0] && first[1] === last[1] ? ring : [...ring, first];
}

function boundsFor(ring: Coordinate[], gl: typeof mapboxgl) {
  const bounds = new gl.LngLatBounds();
  ring.forEach(([lng, lat]) => bounds.extend([lng, lat]));
  return bounds;
}

export function ReportParcelSatelliteMap({
  ring,
  center,
  label,
  onPreviewSettlement,
}: {
  ring: Coordinate[] | null;
  center?: { lng: number; lat: number } | null;
  label?: string | null;
  onPreviewSettlement?: (settlement: Promise<void>) => void;
}) {
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const usableRing = useMemo(
    () => (ring && ring.length >= 3 && ring.every(validCoordinate) ? closeRing(ring) : null),
    [ring],
  );
  const lng = center?.lng;
  const lat = center?.lat;
  const usableCenter = useMemo<Coordinate | null>(
    () =>
      typeof lng === "number" &&
      typeof lat === "number" &&
      Number.isFinite(lng) &&
      Number.isFinite(lat)
        ? [lng, lat]
        : (usableRing?.[0] ?? null),
    [lng, lat, usableRing],
  );

  const visualKey = JSON.stringify([usableCenter, usableRing]);

  useEffect(() => {
    if (!TOKEN || !containerRef.current || !usableCenter) return;

    setUnavailable(null);
    let settle = () => {};
    const settlement = new Promise<void>((resolve) => {
      settle = resolve;
    });
    onPreviewSettlement?.(settlement);
    let terminal = false;
    let map: mapboxgl.Map | undefined;
    const fail = () => {
      if (terminal) return;
      terminal = true;
      setUnavailable(visualKey);
      settle();
    };
    const timer = window.setTimeout(fail, 8000);
    // Register settlement before the import so a quick print still waits for the preview.
    const token = TOKEN;
    void Promise.all([import("mapbox-gl"), import("mapbox-gl/dist/mapbox-gl.css")])
      .then(([{ default: mapboxgl }]) => {
        if (terminal || !containerRef.current) return;
        mapboxgl.accessToken = token;
        map = new mapboxgl.Map({
          container: containerRef.current,
          style: "mapbox://styles/mapbox/satellite-streets-v12",
          center: usableCenter,
          zoom: usableRing ? 16.5 : 18,
          attributionControl: true,
          interactive: true,
          // The delivered-report print helper snapshots this already-rendered map.
          preserveDrawingBuffer: true,
        });

        const activeMap = map;
        map.on("error", fail);
        map.on("load", () => {
          if (terminal) return;
          const map = activeMap;
          if (usableRing) {
            map.addSource("report-parcel", {
              type: "geojson",
              data: {
                type: "Feature",
                properties: {},
                geometry: { type: "Polygon", coordinates: [usableRing] },
              },
            });
            map.addLayer({
              id: "report-parcel-fill",
              type: "fill",
              source: "report-parcel",
              paint: { "fill-color": "#FF6A00", "fill-opacity": 0.12 },
            });
            map.addLayer({
              id: "report-parcel-outline",
              type: "line",
              source: "report-parcel",
              paint: { "line-color": "#FF6A00", "line-width": 3 },
            });
            map.fitBounds(boundsFor(usableRing, mapboxgl), {
              padding: 54,
              maxZoom: 19,
              duration: 0,
            });
          } else {
            new mapboxgl.Marker({ color: "#FF6A00" }).setLngLat(usableCenter).addTo(map);
          }
          map.once("idle", () => {
            if (terminal) return;
            terminal = true;
            clearTimeout(timer);
            settle();
          });
          map.triggerRepaint();
        });
      })
      .catch(fail);

    return () => {
      terminal = true;
      clearTimeout(timer);
      settle();
      map?.remove();
    };
  }, [usableCenter, usableRing, onPreviewSettlement, visualKey]);

  if (!TOKEN || !usableCenter || unavailable === visualKey) {
    return (
      <div className="flex min-h-[260px] flex-col items-center justify-center gap-2 bg-[#0D1B2A] p-8 text-center text-white/70">
        <MapPin className="h-6 w-6 text-[#FF6A00]" />
        <p className="text-sm font-semibold text-white">{label ?? "Selected erf"}</p>
        <p className="max-w-sm text-xs leading-5 text-white/60">
          Satellite context is unavailable for this saved property location. Easy Erf will not
          substitute generated imagery.
        </p>
      </div>
    );
  }

  return (
    <div
      className="relative min-h-[260px] w-full overflow-hidden bg-[#0D1B2A]"
      data-report-satellite-map
    >
      <div
        ref={containerRef}
        className="absolute inset-0 min-h-[260px] w-full"
        aria-label={`Satellite context for ${label ?? "selected erf"}`}
      />
      <div className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-[#0D1B2A]/82 px-3 py-1.5 text-[10px] font-semibold text-white shadow">
        {usableRing
          ? "Satellite context · recorded parcel boundary"
          : "Satellite context · recorded property location"}
      </div>
    </div>
  );
}
