"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Camera, X } from "lucide-react";

import type { CameraCaptureDialogProps } from "@/utils/types/types";
import { openCameraStream, savePhotoToDevice } from "@/utils/camera";

function fileFromDataUrl(dataUrl: string) {
  const [metadata, encoded] = dataUrl.split(",");
  const mimeType = /^data:(.*?);base64$/.exec(metadata)?.[1];

  if (!mimeType || !encoded) {
    throw new Error("The captured photo could not be prepared.");
  }

  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return new File([bytes], `cedar-shop-photo-${Date.now()}.jpg`, {
    type: mimeType,
  });
}

export default function CameraCaptureDialog({
  onCapture,
  onClose,
}: CameraCaptureDialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const mountedRef = useRef(true);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    if (!stream) return;

    const video = videoRef.current;
    if (!video) return;

    video.srcObject = stream;
    void video.play().catch((caughtError: unknown) => {
      console.error("Could not start the camera preview.", caughtError);
      setError("The camera preview could not be started. Try again.");
    });

    return () => {
      video.srcObject = null;
      stream.getTracks().forEach((track) => track.stop());
    };
  }, [stream]);

  async function startCamera() {
    setError("");
    setStarting(true);

    try {
      const cameraStream = await openCameraStream();
      if (!mountedRef.current) {
        cameraStream.getTracks().forEach((track) => track.stop());
        return;
      }
      setStream(cameraStream);
    } catch (caughtError) {
      console.error("Could not open the camera.", caughtError);
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "Camera access could not be started.",
      );
    } finally {
      if (mountedRef.current) setStarting(false);
    }
  }

  function capturePhoto() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setError("Wait for the camera preview, then try again.");
      return;
    }

    const maxDimension = 1280;
    const scale = Math.min(
      1,
      maxDimension / video.videoWidth,
      maxDimension / video.videoHeight,
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const context = canvas.getContext("2d");

    if (!context) {
      setError("The captured photo could not be prepared in this browser.");
      return;
    }

    try {
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const file = fileFromDataUrl(canvas.toDataURL("image/jpeg", 0.78));
      savePhotoToDevice(file);
      onCapture(file);
      onClose();
    } catch (caughtError) {
      console.error("Could not capture the photo.", caughtError);
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : "The photo could not be captured. Try again.",
      );
    }
  }

  return (
    <dialog
      ref={dialogRef}
        className="camera-capture-dialog"
        aria-labelledby={titleId}
        onCancel={(event) => {
          event.preventDefault();
          onClose();
        }}
      >
        <div className="camera-capture-header">
          <div>
            <h2 id={titleId}>Take a photo</h2>
            <div className="camera-capture-help">
              After capture, use the share sheet to save to Photos or Downloads.
              If sharing is unavailable, the photo downloads automatically.
            </div>
          </div>
          <button
            type="button"
            className="camera-capture-close"
            onClick={onClose}
            aria-label="Close camera"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {stream ? (
          <video
            ref={videoRef}
            className="camera-capture-video"
            autoPlay
            playsInline
            muted
            aria-label="Live camera preview"
          />
        ) : (
          <div className="camera-capture-empty">
            <Camera size={32} aria-hidden="true" />
            <span>
              {starting
                ? "Requesting camera permission…"
                : "Allow camera access to take a photo."}
            </span>
            {!starting && (
              <button
                type="button"
                className="button buttonPrimary"
                onClick={() => void startCamera()}
              >
                Use camera
              </button>
            )}
          </div>
        )}

        {error && (
          <div className="camera-capture-error" role="alert">
            {error}
          </div>
        )}

        <div className="camera-capture-actions">
          {stream && (
            <button
              type="button"
              className="button buttonPrimary"
              onClick={capturePhoto}
            >
              <Camera size={18} aria-hidden="true" />
              Capture photo
            </button>
          )}
          <button
            type="button"
            className="button buttonSettings"
            onClick={onClose}
          >
            Cancel
          </button>
        </div>
    </dialog>
  );
}
