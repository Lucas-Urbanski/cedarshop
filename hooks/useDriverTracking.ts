import { useEffect, useState } from "react";
import { doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "@/utils/firebase";
import { updateDeliveryRoute } from "@/utils/route/route";

interface TrackingOptions {
  deliveryId: string;
  isActive: boolean;
}

interface Coordinates {
  lat: number;
  lng: number;
}

interface TrackingError {
  deliveryId: string;
  message: string;
}

// GPS fixes arrive every few seconds, so writing each one would cost a Firestore
// write per fix and repaint every customer's map. Only write when the driver has
// actually moved or enough time has passed.
const WRITE_INTERVAL_MS = 15_000;
const MIN_MOVE_METERS = 20;
const ROUTE_INTERVAL_MS = 60_000;

function metersBetween(from: Coordinates, to: Coordinates) {
  const earthRadius = 6_371_000;
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const deltaLat = toRadians(to.lat - from.lat);
  const deltaLng = toRadians(to.lng - from.lng);
  const startLat = toRadians(from.lat);
  const endLat = toRadians(to.lat);
  const haversine =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(startLat) * Math.cos(endLat) * Math.sin(deltaLng / 2) ** 2;

  return 2 * earthRadius * Math.asin(Math.sqrt(haversine));
}

export function useDriverTracking({ deliveryId, isActive }: TrackingOptions) {
  const [trackingError, setTrackingError] = useState<TrackingError | null>(
    null,
  );

  useEffect(() => {
    if (!isActive) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      return;
    }

    let active = true;
    let lastWriteAt = 0;
    let lastRouteAt = 0;
    let lastSent: Coordinates | null = null;

    const reportError = (caught: unknown, fallback: string) => {
      console.error(fallback, caught);
      if (!active) return;
      setTrackingError({
        deliveryId,
        message: caught instanceof Error ? caught.message : fallback,
      });
    };

    const sendLocation = (position: GeolocationPosition) => {
      const { latitude: lat, longitude: lng, heading, speed } = position.coords;
      const now = Date.now();
      const moved = lastSent ? metersBetween(lastSent, { lat, lng }) : Infinity;

      if (
        lastSent &&
        now - lastWriteAt < WRITE_INTERVAL_MS &&
        moved < MIN_MOVE_METERS
      ) {
        return;
      }

      lastWriteAt = now;
      lastSent = { lat, lng };

      void updateDoc(doc(db, "deliveries", deliveryId), {
        driverLocation: {
          lat,
          lng,
          heading: heading ?? 0,
          speed: speed ?? 0,
          updatedAt: serverTimestamp(),
        },
      })
        .then(() => {
          if (active) setTrackingError(null);
        })
        .catch((caught: unknown) =>
          reportError(caught, "The driver's location could not be updated."),
        );

      if (now - lastRouteAt < ROUTE_INTERVAL_MS) return;

      lastRouteAt = now;
      void updateDeliveryRoute({ deliveryId, origin: { lng, lat } }).catch(
        (caught: unknown) =>
          reportError(caught, "The delivery route could not be updated."),
      );
    };

    const watchId = navigator.geolocation.watchPosition(
      sendLocation,
      (gpsError) => reportError(gpsError, "GPS tracking is unavailable."),
      {
        enableHighAccuracy: true,
        maximumAge: 15_000,
        timeout: 10_000,
      },
    );

    return () => {
      active = false;
      navigator.geolocation.clearWatch(watchId);
    };
  }, [deliveryId, isActive]);

  const unsupported =
    isActive && typeof navigator !== "undefined" && !navigator.geolocation;

  return {
    error: !isActive
      ? null
      : unsupported
        ? "This device does not support live location tracking."
        : trackingError?.deliveryId === deliveryId
          ? trackingError.message
          : null,
  };
}
