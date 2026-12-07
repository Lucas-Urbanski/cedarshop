import { LocateFixed, LocateOff, Pause, Play } from "lucide-react";

import type {
  DriverLocation,
  LocationSharingStatus,
} from "@/utils/types/types";

interface LocationSharingBarProps {
  status: LocationSharingStatus;
  lastSent: DriverLocation | null;
  activeStops: number;
  onPause: () => void;
  onResume: () => void;
}

function describe(
  status: LocationSharingStatus,
  activeStops: number,
  lastSent: DriverLocation | null,
) {
  const customers = activeStops === 1 ? "1 customer" : `${activeStops} customers`;
  switch (status) {
    case "locating":
      return "Finding your location…";
    case "sharing": {
      const time = lastSent
        ? new Date(lastSent.at).toLocaleTimeString("en-CA", {
            hour: "numeric",
            minute: "2-digit",
          })
        : "";
      const accuracy = lastSent ? ` · ±${lastSent.accuracy} m` : "";
      return `Sharing your live location with ${customers}. Updated ${time}${accuracy}.`;
    }
    case "paused":
      return "Location sharing is paused. Customers see your last position.";
    case "denied":
      return "Location access is blocked. Allow location for this site in your browser or phone settings so customers can follow the delivery.";
    case "unavailable":
      return "This device can't provide a location right now.";
    case "error":
      return "Your location couldn't be sent. Retrying with the next reading…";
    default:
      return "";
  }
}

export default function LocationSharingBar({
  status,
  lastSent,
  activeStops,
  onPause,
  onResume,
}: LocationSharingBarProps) {
  if (status === "idle") return null;

  const warning = ["paused", "denied", "unavailable", "error"].includes(status);

  return (
    <div
      className={`driver-location-bar${warning ? " is-warning" : ""}`}
      role="status"
    >
      <span className="driver-location-icon" aria-hidden="true">
        {warning ? <LocateOff size={18} /> : <LocateFixed size={18} />}
      </span>
      <p>
        <strong>Live tracking</strong>
        {describe(status, activeStops, lastSent)}
      </p>
      {status === "paused" ? (
        <button type="button" className="driver-complete-button" onClick={onResume}>
          <Play size={15} aria-hidden="true" /> Resume
        </button>
      ) : (
        status !== "denied" &&
        status !== "unavailable" && (
          <button type="button" className="driver-secondary-button" onClick={onPause}>
            <Pause size={15} aria-hidden="true" /> Pause
          </button>
        )
      )}
    </div>
  );
}
