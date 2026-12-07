"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { doc, onSnapshot, type DocumentData } from "firebase/firestore";
import { db } from "@/utils/firebase";
import type {
  Coordinates,
  CustomerDeliveryMapProps,
} from "@/utils/types/types";

function isCoordinates(value: unknown): value is Coordinates {
  if (typeof value !== "object" || value === null) return false;
  const coordinates = value as { lng?: unknown; lat?: unknown };
  return (
    typeof coordinates.lng === "number" &&
    Number.isFinite(coordinates.lng) &&
    typeof coordinates.lat === "number" &&
    Number.isFinite(coordinates.lat)
  );
}

// Routing needs a paid service, so the arrival estimate is straight-line
// distance at a conservative average speed.
const AVERAGE_SPEED_KMH = 40;

function distanceKm(from: Coordinates, to: Coordinates) {
  const earthRadiusKm = 6371;
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const deltaLat = toRadians(to.lat - from.lat);
  const deltaLng = toRadians(to.lng - from.lng);
  const haversine =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(toRadians(from.lat)) *
      Math.cos(toRadians(to.lat)) *
      Math.sin(deltaLng / 2) ** 2;

  return 2 * earthRadiusKm * Math.asin(Math.sqrt(haversine));
}

function estimateMinutes(data: DocumentData | undefined) {
  if (!data) return null;

  const recorded = data.etaSeconds;
  if (typeof recorded === "number" && Number.isFinite(recorded)) {
    return Math.max(1, Math.round(recorded / 60));
  }

  const driver = isCoordinates(data.driverLocation) ? data.driverLocation : null;
  const destination = isCoordinates(data.destinationLocation)
    ? data.destinationLocation
    : null;
  if (!driver || !destination) return null;

  const minutes = (distanceKm(driver, destination) / AVERAGE_SPEED_KMH) * 60;
  return minutes > 0 ? Math.max(1, Math.round(minutes)) : null;
}

export default function CustomerDeliveryMap({
  deliveryId,
}: CustomerDeliveryMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const [etaMinutes, setEtaMinutes] = useState<number | null>(null);
  const [hasDriverLocation, setHasDriverLocation] = useState(false);
  const [mapError, setMapError] = useState("");

  useEffect(() => {
    if (!mapContainerRef.current) return;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: "https://tiles.openfreemap.org/styles/liberty",
      center: [0, 0],
      zoom: 2,
    });
    let latestData: DocumentData | undefined;
    let mapReady = false;
    let hasFittedLocations = false;
    let lastRoute: unknown;
    let truckMarker: maplibregl.Marker | null = null;
    let destinationMarker: maplibregl.Marker | null = null;

    const updateMap = () => {
      if (!mapReady || !latestData) return;

      const driverLocation = isCoordinates(latestData.driverLocation)
        ? latestData.driverLocation
        : null;
      const destinationLocation = isCoordinates(latestData.destinationLocation)
        ? latestData.destinationLocation
        : null;

      setHasDriverLocation(!!driverLocation);

      if (driverLocation) {
        if (!truckMarker) {
          truckMarker = new maplibregl.Marker({ color: "#d97706" })
            .setLngLat([driverLocation.lng, driverLocation.lat])
            .addTo(map);
        } else {
          truckMarker.setLngLat([driverLocation.lng, driverLocation.lat]);
        }
      }

      if (destinationLocation) {
        if (!destinationMarker) {
          destinationMarker = new maplibregl.Marker({ color: "#16a34a" })
            .setLngLat([destinationLocation.lng, destinationLocation.lat])
            .addTo(map);
        } else {
          destinationMarker.setLngLat([
            destinationLocation.lng,
            destinationLocation.lat,
          ]);
        }
      }

      const routeSource = map.getSource("delivery-route");
      if (
        latestData.routeGeoJson &&
        latestData.routeGeoJson !== lastRoute &&
        routeSource
      ) {
        lastRoute = latestData.routeGeoJson;
        (routeSource as maplibregl.GeoJSONSource).setData(
          latestData.routeGeoJson,
        );
      }

      if (!hasFittedLocations) {
        if (driverLocation && destinationLocation) {
          const bounds = new maplibregl.LngLatBounds()
            .extend([driverLocation.lng, driverLocation.lat])
            .extend([destinationLocation.lng, destinationLocation.lat]);
          map.fitBounds(bounds, { padding: 48, maxZoom: 12 });
          hasFittedLocations = true;
        } else {
          const location = driverLocation ?? destinationLocation;
          if (location) {
            map.setCenter([location.lng, location.lat]);
            map.setZoom(12);
            // Frame the delivery once; after that the customer is free to pan.
            hasFittedLocations = true;
          }
        }
      }
    };

    map.on("load", () => {
      map.addSource("delivery-route", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "delivery-route-line",
        type: "line",
        source: "delivery-route",
        paint: {
          "line-color": "#2563eb",
          "line-width": 5,
          "line-opacity": 0.85,
        },
      });
      mapReady = true;
      updateMap();
    });

    const unsubscribe = onSnapshot(
      doc(db, "deliveries", deliveryId),
      (snapshot) => {
        latestData = snapshot.data();
        setEtaMinutes(estimateMinutes(latestData));
        setMapError("");
        updateMap();
      },
      (error) => {
        console.error("Could not load delivery tracking.", error);
        setMapError("Live delivery tracking could not be loaded.");
      },
    );

    return () => {
      unsubscribe();
      map.remove();
    };
  }, [deliveryId]);

  return (
    <div className="relative h-[450px] w-full overflow-hidden rounded-xl border">
      {etaMinutes !== null && (
        <div className="absolute left-3 top-3 z-10 rounded-lg bg-white/95 px-4 py-2 text-sm font-semibold shadow">
          Estimated arrival: ~{etaMinutes} min
        </div>
      )}
      {!hasDriverLocation && !mapError && (
        <p className="absolute bottom-3 left-3 z-10 rounded-lg bg-white/95 px-3 py-2 text-sm shadow">
          Waiting for the driver&apos;s first location update.
        </p>
      )}
      {mapError && (
        <p
          role="alert"
          className="absolute bottom-3 left-3 z-10 rounded-lg bg-white/95 px-3 py-2 text-sm text-red-700 shadow"
        >
          {mapError}
        </p>
      )}
      <div ref={mapContainerRef} className="h-full w-full" />
    </div>
  );
}
