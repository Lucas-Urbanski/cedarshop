import { useEffect, useRef, useState } from "react";
import { doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "@/utils/firebase";
import { updateDeliveryRoute } from "@/utils/route/route";

interface TrackingOptions {
  deliveryId: string;
  isActive: boolean;
}

export function useDriverTracking({
  deliveryId,
  isActive,
}: TrackingOptions) {
  const lastRouteUpdateRef = useRef<number>(0);
  const [trackingError, setTrackingError] = useState<{
    deliveryId: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!isActive) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      return;
    }

    const updatePosition = async (position: GeolocationPosition) => {
      const { latitude: lat, longitude: lng, heading, speed } = position.coords;
      const now = Date.now();

      await updateDoc(doc(db, "deliveries", deliveryId), {
        driverLocation: {
          lat,
          lng,
          heading: heading ?? 0,
          speed: speed ?? 0,
          updatedAt: serverTimestamp(),
        },
      });

      setTrackingError(null);
      if (now - lastRouteUpdateRef.current >= 60_000) {
        lastRouteUpdateRef.current = now;
        try {
          await updateDeliveryRoute({
            deliveryId,
            origin: { lng, lat },
          });
        } catch (routeError) {
          console.error("Could not update the delivery route.", routeError);
          setTrackingError({
            deliveryId,
            message:
              routeError instanceof Error
                ? routeError.message
                : "The delivery route could not be updated.",
          });
        }
      }
    };

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        void updatePosition(position).catch((updateError: unknown) => {
          console.error("Could not update the driver's location.", updateError);
          setTrackingError({
            deliveryId,
            message:
              updateError instanceof Error
                ? updateError.message
                : "The driver's location could not be updated.",
          });
        });
      },
      (gpsError) => {
        console.error("GPS tracking error.", gpsError);
        setTrackingError({
          deliveryId,
          message: gpsError.message || "GPS tracking is unavailable.",
        });
      },
      {
        enableHighAccuracy: true,
        maximumAge: 5000,
        timeout: 10000,
      },
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [deliveryId, isActive]);

  const unsupported =
    isActive &&
    typeof navigator !== "undefined" &&
    !navigator.geolocation;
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