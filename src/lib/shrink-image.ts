import { MAX_UPLOAD_BYTES } from "./limits";

// Runs in the browser. A phone photo is several megabytes; before it is sent it
// is scaled down to a size that still looks sharp on any screen. Uploads are
// then quick on a mobile connection and stay under the size limit. A PNG or WebP
// (a logo, a QR code, a screenshot) is sent as it is unless it is over the limit.
// An animated picture is never touched: scaling would keep only its first frame.
export async function shrinkImage(file: File, maxSide = 2000): Promise<File> {
  const photo = file.type === "image/jpeg";
  if (file.type === "image/gif" || (photo ? file.size < 400_000 : file.size <= MAX_UPLOAD_BYTES)) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const pen = canvas.getContext("2d")!;
    pen.fillStyle = "#fff"; // a see-through picture becomes a JPEG, which has no see-through
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" }) : file;
  } catch {
    return file; // a browser that cannot do this sends the original
  }
}

/**
 * Sends one picture and returns its address. Throws the sentence to show the person:
 * the server's own when it gave one, and a plain one when the picture is too big or
 * the connection dropped.
 */
export async function uploadImage(file: File, to: string, tr: (key: string, values?: (string | number)[]) => string): Promise<string> {
  const small = await shrinkImage(file);
  if (small.size > MAX_UPLOAD_BYTES) throw new Error(tr("upload.pictures_must_be_mb_or_smaller", [MAX_UPLOAD_BYTES / 1024 / 1024]));
  const body = new FormData();
  body.set("file", small);
  const data = await fetch(to, { method: "POST", body }).then((res) => res.json() as Promise<{ url?: string; error?: string }>).catch(() => ({}) as { url?: string; error?: string });
  if (!data.url) throw new Error(data.error ?? tr("common.upload_failed"));
  return data.url;
}
