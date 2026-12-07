import type { DriverLocation } from "@/utils/types/types";

/** A shared position older than this is shown as possibly out of date. */
export const staleLocationMs = 3 * 60_000;

/** Great-circle distance between two points, in metres. */
export function distanceInMetres(
  from: Pick<DriverLocation, "lat" | "lng">,
  to: Pick<DriverLocation, "lat" | "lng">,
) {
  const radius = 6_371_000;
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const deltaLat = toRadians(to.lat - from.lat);
  const deltaLng = toRadians(to.lng - from.lng);
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(toRadians(from.lat)) *
      Math.cos(toRadians(to.lat)) *
      Math.sin(deltaLng / 2) ** 2;
  return 2 * radius * Math.asin(Math.sqrt(a));
}

export function locationAgeMs(location: DriverLocation, now: number) {
  const time = Date.parse(location.at);
  return Number.isNaN(time) ? Infinity : Math.max(0, now - time);
}

export function describeLocationAge(location: DriverLocation, now: number) {
  const age = locationAgeMs(location, now);
  if (!Number.isFinite(age)) return "time unknown";
  if (age < 60_000) return "just now";
  const minutes = Math.round(age / 60_000);
  if (minutes < 60) return `${minutes} min ago`;
  return new Date(location.at).toLocaleTimeString("en-CA", {
    hour: "numeric",
    minute: "2-digit",
  });
}

/** OpenStreetMap embed centred on the location, with a marker. No API key. */
export function locationEmbedUrl({ lat, lng }: DriverLocation) {
  const latSpan = 0.006;
  const lngSpan = 0.01;
  const bbox = [lng - lngSpan, lat - latSpan, lng + lngSpan, lat + latSpan]
    .map((value) => value.toFixed(5))
    .join(",");
  const params = new URLSearchParams({
    bbox,
    layer: "mapnik",
    marker: `${lat.toFixed(5)},${lng.toFixed(5)}`,
  });
  return `https://www.openstreetmap.org/export/embed.html?${params}`;
}

export function locationMapsUrl({ lat, lng }: DriverLocation) {
  return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(5)},${lng.toFixed(5)}`;
}
