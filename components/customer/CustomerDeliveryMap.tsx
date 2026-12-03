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
        const etaSeconds = latestData?.etaSeconds;
        setEtaMinutes(
          typeof etaSeconds === "number"
            ? Math.max(1, Math.round(etaSeconds / 60))
            : null,
        );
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
