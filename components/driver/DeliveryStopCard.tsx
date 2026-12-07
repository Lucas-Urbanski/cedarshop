import { Camera, Check, Clock3, Image as ImageIcon, MapPin, Navigation, Package, Phone, Truck } from "lucide-react";
import type { DeliveryStopCardProps } from "@/utils/types/types";
import { formatDeliveryTime } from "@/utils/deliveryProof";
import { navigationUrl } from "@/utils/driverNavigation";

export default function DeliveryStopCard({
  delivery,
  onStartDelivery,
  onCompleteDelivery,
  onViewProof,
  disabled = false,
}: DeliveryStopCardProps) {
  const itemCount = delivery.items.reduce((total, item) => total + item.quantity, 0);

  return (
    <article
      className={`driver-stop-card${delivery.status === "Delivered" ? " is-delivered" : ""}`}
      aria-labelledby={`stop-${delivery.id}`}
    >
      <div className="driver-stop-head">
        <div>
          <p className="driver-stop-kicker">ORDER {delivery.orderId}</p>
          <h3 id={`stop-${delivery.id}`}>{delivery.customer}</h3>
        </div>
        <span className={`driver-status status-${delivery.status.toLowerCase().replace(" ", "-")}`}>
          {delivery.status}
        </span>
      </div>

      <div className="driver-stop-time">
        <Clock3 size={16} aria-hidden="true" />
        <span>{delivery.scheduledTime}</span>
        <span className="driver-stop-separator">·</span>
        <span>Stop {delivery.id}</span>
      </div>

      <div className="driver-stop-address">
        <span className="driver-detail-icon"><MapPin size={18} aria-hidden="true" /></span>
        <div>
          <strong>{delivery.address}</strong>
          <span>{delivery.city}</span>
        </div>
        <a
          className="driver-map-link"
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${delivery.address}, ${delivery.city}`)}`}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open map to ${delivery.address}, ${delivery.city}`}
        >
          Directions
        </a>
      </div>

      <div className="driver-items">
        <div className="driver-items-heading">
          <span><Package size={16} aria-hidden="true" /> Load details</span>
          <strong>{itemCount} pieces</strong>
        </div>
        <ul>
          {delivery.items.map((item) => (
            <li key={`${item.name}-${item.unit}`}>
              <span>{item.name}</span>
              <strong>{item.quantity} {item.unit}</strong>
            </li>
          ))}
        </ul>
      </div>

      {delivery.instructions && (
        <p className="driver-instructions">
          <strong>Delivery note</strong>
          {delivery.instructions}
        </p>
      )}

      <div className="driver-stop-actions">
        <a
          className="driver-call-link"
          href={`tel:${delivery.phone}`}
          aria-label={`Call ${delivery.customer}`}
        >
          <Phone size={16} aria-hidden="true" /> Call customer
        </a>
        {delivery.status === "Ready" && (
          <button
            type="button"
            className="driver-complete-button"
            onClick={() => onStartDelivery(delivery)}
            disabled={disabled}
          >
            <Truck size={17} aria-hidden="true" />
            {disabled ? "Updating…" : "Start delivery"}
          </button>
        )}
        {delivery.status === "In Progress" && (
          <div className="driver-stop-action-group">
            {/* Shown only once the stop is saved as In Progress, so
                navigation never starts for a stop that failed to start. */}
            {delivery.address.trim() && (
              <a
                className="driver-complete-button"
                href={navigationUrl(delivery.address, delivery.city)}
                target="_blank"
                rel="noreferrer"
                aria-label={`Navigate to ${delivery.address}, ${delivery.city}`}
              >
                <Navigation size={17} aria-hidden="true" />
                Navigate
              </a>
            )}
            <button
              type="button"
              className="driver-secondary-button"
              onClick={() => onCompleteDelivery(delivery)}
              disabled={disabled}
            >
              <Camera size={17} aria-hidden="true" />
              Mark delivered
            </button>
          </div>
        )}
        {delivery.status === "Delivered" && (
          <button
            type="button"
            className="driver-secondary-button"
            onClick={() => onViewProof(delivery)}
          >
            {delivery.proofPhoto ? (
              <ImageIcon size={16} aria-hidden="true" />
            ) : (
              <Check size={16} aria-hidden="true" />
            )}
            View proof
          </button>
        )}
      </div>

      {(delivery.startedAt || delivery.deliveredAt) && (
        <p className="driver-stop-timeline">
          {delivery.startedAt && (
            <span>Started {formatDeliveryTime(delivery.startedAt)}</span>
          )}
          {delivery.deliveredAt && (
            <span>
              Delivered {formatDeliveryTime(delivery.deliveredAt)}
              {delivery.proofReceivedBy && ` · ${delivery.proofReceivedBy}`}
            </span>
          )}
        </p>
      )}
    </article>
  );
}
