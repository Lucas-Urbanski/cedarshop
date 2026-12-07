"use client";

import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Camera, Check, RotateCcw, X } from "lucide-react";

import type { DeliveryProofDialogProps } from "@/utils/types/types";
import { compressProofPhoto } from "@/utils/deliveryProof";

export default function DeliveryProofDialog({
  delivery,
  saving,
  error,
  onCancel,
  onSubmit,
}: DeliveryProofDialogProps) {
  const titleId = useId();
  const cameraInput = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState("");
  const [processing, setProcessing] = useState(false);
  const [receivedBy, setReceivedBy] = useState("");
  const [note, setNote] = useState("");
  const [localError, setLocalError] = useState("");

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) onCancel();
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onCancel, saving]);

  async function selectPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setLocalError("");
    setProcessing(true);
    try {
      setPhoto(await compressProofPhoto(file));
    } catch (caughtError) {
      console.error("Could not process delivery proof photo.", caughtError);
      setLocalError(
        caughtError instanceof Error
          ? caughtError.message
          : "The photo could not be processed. Please try again.",
      );
    } finally {
      setProcessing(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = receivedBy.trim();

    if (!photo) {
      setLocalError("Take a photo of the delivered load first.");
      return;
    }
    if (!name) {
      setLocalError("Enter the name of the person who received the delivery.");
      return;
    }

    setLocalError("");
    onSubmit({ photo, receivedBy: name, note: note.trim() });
  }

  const message = localError || error;

  return (
    <div className="driver-dialog-backdrop">
      <form
        className="driver-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={submit}
      >
        <div className="driver-dialog-head">
          <div>
            <p className="driver-stop-kicker">ORDER {delivery.orderId}</p>
            <h2 id={titleId}>Proof of delivery</h2>
            <p>{delivery.customer}</p>
          </div>
          <button
            type="button"
            className="driver-dialog-close"
            onClick={onCancel}
            disabled={saving}
            aria-label="Close proof of delivery"
          >
            <X size={18} />
          </button>
        </div>

        <input
          ref={cameraInput}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={selectPhoto}
          hidden
        />

        {photo ? (
          <figure className="driver-proof-preview">
            {/* eslint-disable-next-line @next/next/no-img-element -- local data URL preview */}
            <img src={photo} alt="Captured delivery proof" />
            <button
              type="button"
              className="driver-secondary-button"
              onClick={() => cameraInput.current?.click()}
              disabled={processing || saving}
            >
              <RotateCcw size={16} aria-hidden="true" /> Retake photo
            </button>
          </figure>
        ) : (
          <button
            type="button"
            className="driver-proof-capture"
            onClick={() => cameraInput.current?.click()}
            disabled={processing || saving}
          >
            <Camera size={30} aria-hidden="true" />
            <strong>{processing ? "Processing photo…" : "Take photo"}</strong>
            <span>Show the load at the drop-off spot</span>
          </button>
        )}

        <label className="driver-field">
          <span>Received by</span>
          <input
            type="text"
            value={receivedBy}
            onChange={(event) => setReceivedBy(event.target.value)}
            placeholder="Name of the person on site"
            maxLength={120}
            autoComplete="off"
            required
          />
        </label>

        <label className="driver-field">
          <span>Note (optional)</span>
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="e.g. Left beside the garage, customer not home"
            maxLength={500}
            rows={3}
          />
        </label>

        {message && (
          <p className="driver-form-error" role="alert">
            {message}
          </p>
        )}

        <div className="driver-dialog-actions">
          <button
            type="button"
            className="driver-secondary-button"
            onClick={onCancel}
            disabled={saving}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="driver-complete-button"
            disabled={saving || processing}
          >
            <Check size={17} aria-hidden="true" />
            {saving ? "Saving…" : "Confirm delivered"}
          </button>
        </div>
      </form>
    </div>
  );
}
