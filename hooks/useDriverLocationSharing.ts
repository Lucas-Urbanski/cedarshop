"use client";

import { useEffect, useRef, useState } from "react";
import { doc, writeBatch } from "firebase/firestore";

import type {
  DriverLocation,
  LocationSharingStatus,
} from "@/utils/types/types";
import { distanceInMetres } from "@/utils/driverLocation";
import { db } from "@/utils/firebase";

/** Never write more often than this. */
const minIntervalMs = 15_000;
/** Write at least this often while stopped, so customers see a fresh time. */
const heartbeatMs = 60_000;
/** Between heartbeats, only write when the driver has moved this far. */
const minDistanceM = 25;

/**
 * While the driver has stops In Progress, watches the device position and
 * writes it to each of those deliveries so customers and dispatch can follow
 * the truck. Stops sharing as soon as no stop is In Progress.
 */
export default function useDriverLocationSharing(stopIds: readonly string[]) {
  const [paused, setPaused] = useState(false);
  const [watchState, setWatchState] = useState<{
    stopKey: string;
    status: LocationSharingStatus;
  }>({ stopKey: "", status: "locating" });
  const [lastSent, setLastSent] = useState<DriverLocation | null>(null);
  const lastWrite = useRef<{ lat: number; lng: number; time: number } | null>(
    null,
  );
  const writing = useRef(false);
  const stopKey = [...stopIds].sort().join("|");

  useEffect(() => {
    if (!stopKey || paused) return;
    if (!("geolocation" in navigator)) return;

    const ids = stopKey.split("|");
    lastWrite.current = null;

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const { latitude: lat, longitude: lng } = position.coords;
        const now = Date.now();
        const previous = lastWrite.current;

        if (previous) {
          const elapsed = now - previous.time;
          if (elapsed < minIntervalMs) return;
          if (
            elapsed < heartbeatMs &&
            distanceInMetres(previous, { lat, lng }) < minDistanceM
          ) {
            return;
          }
        }
        // Skip while offline or while a write is pending, so queued writes
        // never pile up; the next reading after reconnecting is sent.
        if (writing.current || !navigator.onLine) return;

        const location: DriverLocation = {
          lat,
          lng,
          accuracy: Math.round(position.coords.accuracy),
          at: new Date(now).toISOString(),
        };
        const batch = writeBatch(db);
        ids.forEach((id) =>
          batch.update(doc(db, "deliveries", id), { driverLocation: location }),
        );

        writing.current = true;
        lastWrite.current = { lat, lng, time: now };
        batch
          .commit()
          .then(() => {
            setLastSent(location);
            setWatchState({ stopKey, status: "sharing" });
          })
          .catch((error: unknown) => {
            console.error("Could not share driver location.", error);
            lastWrite.current = previous;
            setWatchState({ stopKey, status: "error" });
          })
          .finally(() => {
            writing.current = false;
          });
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          setWatchState({ stopKey, status: "denied" });
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          setWatchState({ stopKey, status: "unavailable" });
        }
        // Timeouts are transient: keep watching.
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 },
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [stopKey, paused]);

  const locationUnavailable =
    typeof navigator !== "undefined" && !("geolocation" in navigator);
  const currentWatchStatus =
    watchState.stopKey === stopKey ? watchState.status : "locating";
  const status: LocationSharingStatus = !stopKey
    ? "idle"
    : locationUnavailable
      ? "unavailable"
      : paused
        ? "paused"
        : currentWatchStatus;

  return {
    status,
    lastSent,
    activeStops: stopIds.length,
    pause: () => setPaused(true),
    resume: () => setPaused(false),
  };
}
