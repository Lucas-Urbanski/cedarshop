import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { defineSecret } from "firebase-functions/params";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";

const app = getApps().length ? getApps()[0] : initializeApp();
const db = getFirestore(app);
const orsApiKey = defineSecret("ORS_API_KEY");

interface Coordinates {
  lng: number;
  lat: number;
}

function isCoordinates(value: unknown): value is Coordinates {
  if (typeof value !== "object" || value === null) return false;
  const { lng, lat } = value as Record<string, unknown>;
  return (
    typeof lng === "number" &&
    Number.isFinite(lng) &&
    lng >= -180 &&
    lng <= 180 &&
    typeof lat === "number" &&
    Number.isFinite(lat) &&
    lat >= -90 &&
    lat <= 90
  );
}

export const updateDeliveryRoute = onCall(
  { secrets: [orsApiKey] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in to update delivery tracking.");
    }

    const deliveryId =
      typeof request.data?.deliveryId === "string"
        ? request.data.deliveryId.trim()
        : "";
    const origin = request.data?.origin;
    if (!deliveryId || deliveryId.length > 128 || !isCoordinates(origin)) {
      throw new HttpsError("invalid-argument", "A valid delivery ID and driver location are required.");
    }

    const userSnapshot = await db.collection("users").doc(request.auth.uid).get();
    // Administrators run the whole workflow, including the driver route, so
    // they may refresh a route just as the assigned driver can.
    const role = String(userSnapshot.data()?.role ?? "").toLowerCase();
    if (role !== "driver" && role !== "administrator") {
      throw new HttpsError("permission-denied", "Driver access is required.");
    }

    const apiKey = orsApiKey.value();
    if (!apiKey) {
      throw new HttpsError("failed-precondition", "Delivery routing is not configured.");
    }

    const deliveryRef = db.collection("deliveries").doc(deliveryId);
    const delivery = await db.runTransaction(async (transaction) => {
      const deliverySnapshot = await transaction.get(deliveryRef);
      if (!deliverySnapshot.exists) {
        throw new HttpsError("not-found", "This delivery could not be found.");
      }

      const data = deliverySnapshot.data();
      if (
        !data ||
        (data.driverUid !== request.auth?.uid && data.isDemo !== true)
      ) {
        throw new HttpsError("permission-denied", "You are not assigned to this delivery.");
      }
      if (data.status !== "In Progress") {
        throw new HttpsError("failed-precondition", "Route tracking is available while a delivery is in progress.");
      }
      if (
        !isCoordinates(data.driverLocation) ||
        data.driverLocation.lng !== origin.lng ||
        data.driverLocation.lat !== origin.lat
      ) {
        throw new HttpsError("failed-precondition", "Send a current driver location before updating the route.");
      }

      const locationUpdatedAt = (
        data.driverLocation as Coordinates & {
          updatedAt?: { toMillis?: () => number };
        }
      ).updatedAt;
      if (
        !locationUpdatedAt ||
        typeof locationUpdatedAt.toMillis !== "function" ||
        Date.now() - locationUpdatedAt.toMillis() > 120_000
      ) {
        throw new HttpsError("failed-precondition", "The driver location is too old to update the route.");
      }

      const previousRequestAt = data.routeRequestedAt;
      if (
        previousRequestAt &&
        typeof previousRequestAt.toMillis === "function" &&
        Date.now() - previousRequestAt.toMillis() < 60_000
      ) {
        throw new HttpsError("resource-exhausted", "Route updates are limited to once per minute.");
      }

      transaction.update(deliveryRef, { routeRequestedAt: new Date() });
      return data;
    });

    let destination = isCoordinates(delivery.destinationLocation)
      ? delivery.destinationLocation
      : null;
    try {
      if (!destination) {
        const address =
          typeof delivery.address === "string" ? delivery.address.trim() : "";
        const city = typeof delivery.city === "string" ? delivery.city.trim() : "";
        if (!address || !city) {
          throw new HttpsError("failed-precondition", "This delivery is missing its destination address.");
        }

        const geocodeUrl = new URL(
          "https://api.openrouteservice.org/geocode/search",
        );
        geocodeUrl.searchParams.set("text", `${address}, ${city}`);
        geocodeUrl.searchParams.set("size", "1");
        const geocodeResponse = await fetch(geocodeUrl, {
          headers: { Authorization: apiKey },
        });
        if (!geocodeResponse.ok) {
          console.error("OpenRouteService geocoding failed.", geocodeResponse.status);
          throw new HttpsError("unavailable", "The delivery address could not be located.");
        }

        const geocodeData = await geocodeResponse.json();
        const coordinates = geocodeData.features?.[0]?.geometry?.coordinates;
        if (
          !Array.isArray(coordinates) ||
          !isCoordinates({ lng: coordinates[0], lat: coordinates[1] })
        ) {
          throw new HttpsError("failed-precondition", "The delivery address could not be located.");
        }
        destination = { lng: coordinates[0], lat: coordinates[1] };
      }

      const routeResponse = await fetch(
        "https://api.openrouteservice.org/v2/directions/driving-hgv/geojson",
        {
          method: "POST",
          headers: {
            Authorization: apiKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            coordinates: [
              [origin.lng, origin.lat],
              [destination.lng, destination.lat],
            ],
          }),
        },
      );
      if (!routeResponse.ok) {
        console.error("OpenRouteService route calculation failed.", routeResponse.status);
        throw new HttpsError("unavailable", "The delivery route could not be calculated.");
      }

      const routeGeoJson = await routeResponse.json();
      const summary = routeGeoJson.features?.[0]?.properties?.summary;
      if (
        typeof summary?.duration !== "number" ||
        !Number.isFinite(summary.duration) ||
        typeof summary?.distance !== "number" ||
        !Number.isFinite(summary.distance)
      ) {
        throw new HttpsError("unavailable", "The delivery route response was invalid.");
      }

      await deliveryRef.update({
        routeGeoJson,
        etaSeconds: Math.round(summary.duration),
        remainingMeters: Math.round(summary.distance),
        destinationLocation: destination,
        routeUpdatedAt: new Date(),
      });
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      console.error("Could not update the delivery route.", error);
      throw new HttpsError("unavailable", "Delivery tracking could not be updated.");
    }

    return { success: true };
  },
);

const REPORT_RETENTION_YEARS = 7;

function reportPeriodEnd(periodType: string, period: string) {
  if (periodType === "yearly") return new Date(`${period}-12-31T23:59:59`);

  const [year, month] = period.split("-").map(Number);
  return new Date(year, month, 0, 23, 59, 59);
}

/** Reports are kept for seven years; this removes anything older. */
export const purgeExpiredReports = onSchedule(
  { schedule: "every day 03:00", timeZone: "America/Edmonton" },
  async () => {
    const cutoff = new Date();
    cutoff.setFullYear(cutoff.getFullYear() - REPORT_RETENTION_YEARS);

    const reports = await db.collection("reports").get();
    const expired = reports.docs.filter((document) => {
      const data = document.data();
      const periodType =
        typeof data.periodType === "string" ? data.periodType : "yearly";
      const period =
        typeof data.period === "string"
          ? data.period
          : String(data.createdAt ?? "").slice(0, 4);

      if (!/^\d{4}(-\d{2})?$/.test(period)) return false;

      const end = reportPeriodEnd(periodType, period);
      return Number.isFinite(end.getTime()) && end < cutoff;
    });

    await Promise.all(expired.map((document) => document.ref.delete()));
    console.log(
      `Deleted ${expired.length} report(s) past the ${REPORT_RETENTION_YEARS} year retention.`,
    );
  },
);
