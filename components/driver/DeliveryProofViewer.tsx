"use client";

import { useEffect, useId } from "react";
import { X } from "lucide-react";

import type { DeliveryProofViewerProps } from "@/utils/types/types";
import { formatDeliveryTime } from "@/utils/deliveryProof";

export default function DeliveryProofViewer({
  delivery,
  onClose,
}: DeliveryProofViewerProps) {
  const titleId = useId();

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <div className="driver-dialog-backdrop" onClick={onClose}>
      <div
        className="driver-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="driver-dialog-head">
          <div>
            <p className="driver-stop-kicker">ORDER {delivery.orderId}</p>
            <h2 id={titleId}>Delivery proof</h2>
            <p>{delivery.customer}</p>
          </div>
          <button
            type="button"
            className="driver-dialog-close"
            onClick={onClose}
            aria-label="Close delivery proof"
          >
            <X size={18} />
          </button>
        </div>

        {delivery.proofPhoto ? (
          <figure className="driver-proof-preview">
            {/* eslint-disable-next-line @next/next/no-img-element -- stored data URL */}
            <img src={delivery.proofPhoto} alt={`Delivery proof for order ${delivery.orderId}`} />
          </figure>
        ) : (
          <p className="driver-instructions">No photo was recorded for this stop.</p>
        )}

        <dl className="driver-proof-details">
          <div>
            <dt>Received by</dt>
            <dd>{delivery.proofReceivedBy || "Not recorded"}</dd>
          </div>
          <div>
            <dt>Delivered</dt>
            <dd>{formatDeliveryTime(delivery.deliveredAt) || "Not recorded"}</dd>
          </div>
          {delivery.proofNote && (
            <div>
              <dt>Note</dt>
              <dd>{delivery.proofNote}</dd>
            </div>
          )}
        </dl>

        <div className="driver-dialog-actions">
          <button type="button" className="driver-secondary-button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
