/**
 * Delivery proof photos are stored directly on the delivery document as a
 * compressed JPEG data URL. Keep this limit in sync with firestore.rules.
 */
export const maxProofPhotoLength = 400_000;

/** Phone cameras commonly produce 3–12 MB images; they are resized below. */
const maxProofInputBytes = 20_000_000;

const attempts = [
  { maxDimension: 1280, quality: 0.72 },
  { maxDimension: 1024, quality: 0.65 },
  { maxDimension: 800, quality: 0.6 },
];

export async function compressProofPhoto(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose a photo file.");
  }
  if (file.size > maxProofInputBytes) {
    throw new Error("This photo is too large. Take a new photo instead.");
  }

  const image = await createImageBitmap(file);

  try {
    for (const { maxDimension, quality } of attempts) {
      const scale = Math.min(
        1,
        maxDimension / image.width,
        maxDimension / image.height,
      );
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext("2d");

      if (!context) {
        throw new Error("The photo could not be processed in this browser.");
      }

      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      if (dataUrl.length <= maxProofPhotoLength) return dataUrl;
    }
  } finally {
    image.close();
  }

  throw new Error(
    "The photo could not be compressed enough to save. Take a new photo.",
  );
}

export function formatDeliveryTime(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-CA", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
