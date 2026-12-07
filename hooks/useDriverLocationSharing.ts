"use client";

import { useEffect, useRef, useState } from "react";
import { doc, writeBatch } from "firebase/firestore";

import type { DriverLocation, LocationSharingStatus } from "@/types/types";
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
  const [watchStatus, setWatchStatus] =
    useState<LocationSharingStatus>("locating");
  const [lastSent, setLastSent] = useState<DriverLocation | null>(null);
  const lastWrite = useRef<{ lat: number; lng: number; time: number } | null>(
    null,
  );
  const writing = useRef(false);
  const stopKey = [...stopIds].sort().join("|");

  useEffect(() => {
    if (!stopKey || paused) return;
    if (!("geolocation" in navigator)) {
      setWatchStatus("unavailable");
      return;
    }

    const ids = stopKey.split("|");
    lastWrite.current = null;
    setWatchStatus("locating");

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
            setWatchStatus("sharing");
          })
          .catch((error: unknown) => {
            console.error("Could not share driver location.", error);
            lastWrite.current = previous;
            setWatchStatus("error");
          })
          .finally(() => {
            writing.current = false;
          });
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          setWatchStatus("denied");
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          setWatchStatus("unavailable");
        }
        // Timeouts are transient: keep watching.
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 },
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [stopKey, paused]);

  const status: LocationSharingStatus = !stopKey
    ? "idle"
    : paused
      ? "paused"
      : watchStatus;

  return {
    status,
    lastSent,
    activeStops: stopIds.length,
    pause: () => setPaused(true),
    resume: () => setPaused(false),
  };
}
