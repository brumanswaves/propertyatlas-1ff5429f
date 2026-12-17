// Temporary Mapbox results belong to the current map only. Never persist, log or
// use these coordinates as property identity. A public map token alone is not opt-in.
export type MapPinResult = { address: string; lat: number; lng: number };
export function locatorEnabled() {
  return (
    import.meta.env.VITE_ENABLE_TEMPORARY_LOCATOR === "true" &&
    Boolean(import.meta.env.VITE_MAPBOX_ACCESS_TOKEN)
  );
}
export function readPins(data: unknown): MapPinResult[] {
  if (!data || typeof data !== "object" || !("features" in data) || !Array.isArray(data.features))
    throw new Error("Invalid location response");
  const pins: MapPinResult[] = [];
  for (const f of data.features.slice(0, 5)) {
    const p = f?.properties;
    if (
      p?.context?.country?.country_code?.toUpperCase() !== "ZA" ||
      f.geometry?.type !== "Point" ||
      !Array.isArray(f.geometry.coordinates)
    )
      continue;
    const [lng, lat] = f.geometry.coordinates;
    const label = p.full_address ?? [p.name, p.place_formatted].filter(Boolean).join(", ");
    if (
      typeof label !== "string" ||
      !label.trim() ||
      !Number.isFinite(lng) ||
      !Number.isFinite(lat) ||
      lng < 16 ||
      lng > 33 ||
      lat < -35 ||
      lat > -22
    )
      continue;
    pins.push({ address: label.trim(), lat, lng });
  }
  if (data.features.length && !pins.length) throw new Error("No usable location");
  return pins;
}
export async function locateOnMap(query: string, signal: AbortSignal) {
  if (!locatorEnabled() || query.trim().length < 3 || query.length > 180 || query.includes(";"))
    throw new Error("Location unavailable");
  const url = new URL("https://api.mapbox.com/search/geocode/v6/forward");
  url.search = new URLSearchParams({
    q: query.trim(),
    country: "za",
    types: "address,street,place,neighborhood,locality",
    autocomplete: "false",
    permanent: "false",
    limit: "5",
    access_token: import.meta.env.VITE_MAPBOX_ACCESS_TOKEN,
  }).toString();
  const res = await fetch(url, {
    signal,
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
  });
  if (!res.ok) throw new Error("Location unavailable");
  return readPins(await res.json());
}
