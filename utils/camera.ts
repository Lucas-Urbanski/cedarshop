export async function openCameraStream(): Promise<MediaStream> {
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices?.getUserMedia
  ) {
    throw new Error("Camera access is not available in this browser.");
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "NotAllowedError") {
      throw new Error(
        "Camera permission is required. Allow camera access in your browser settings, then try again.",
      );
    }

    if (error instanceof DOMException && error.name === "NotFoundError") {
      throw new Error("No camera was found on this device.");
    }

    throw new Error(
      "Camera access could not be started. Check your browser permissions and try again.",
    );
  }
}

function downloadPhoto(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function savePhotoToDevice(file: File) {
  if (typeof navigator === "undefined") {
    throw new Error("Photos can only be saved from a browser.");
  }

  const shareData = { files: [file], title: "Cedar Shop photo" };

  try {
    if (navigator.share && navigator.canShare?.(shareData)) {
      void navigator.share(shareData).catch((error: unknown) => {
        if (error instanceof Error && error.name === "AbortError") return;
        console.error(
          "Could not open the photo share sheet; downloading instead.",
          error,
        );
        downloadPhoto(file);
      });
      return;
    }
  } catch (error) {
    console.error(
      "Could not open the photo share sheet; downloading instead.",
      error,
    );
  }

  downloadPhoto(file);
}
