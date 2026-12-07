"use client";

import { useEffect, useState } from "react";

import type { DriverLocation } from "@/utils/types/types";
import {
  describeLocationAge,
  locationAgeMs,
  locationEmbedUrl,
  locationMapsUrl,
  staleLocationMs,
} from "@/utils/driverLocation";

interface LiveLocationMapProps {
  location: DriverLocation;
  /** Used for the map's accessible title, e.g. "Driver for order CS-2481". */
  label: string;
}

/** Re-renders periodically so "updated N min ago" stays current. */
function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

export default function LiveLocationMap({ location, label }: LiveLocationMapProps) {
  const now = useNow(15_000);
  const stale = locationAgeMs(location, now) > staleLocationMs;

  return (
    <div>
      <iframe
        title={`Live map: ${label}`}
        src={locationEmbedUrl(location)}
        className="h-64 w-full rounded-lg border border-black/10 bg-gray-100"
        loading="lazy"
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <p className={stale ? "font-medium text-amber-600" : "opacity-70"}>
          <span
            aria-hidden="true"
            className={`mr-1.5 inline-block h-2 w-2 rounded-full ${stale ? "bg-amber-500" : "animate-pulse bg-green-600"}`}
          />
          {stale ? "Last known position, " : "Live · updated "}
          {describeLocationAge(location, now)} · accurate to about{" "}
          {location.accuracy} m
        </p>
        <a
          href={locationMapsUrl(location)}
          target="_blank"
          rel="noreferrer"
          className="font-semibold text-green-700 underline-offset-2 hover:underline"
        >
          Open in Google Maps
        </a>
      </div>
    </div>
  );
}
