// Browser-side work for the cover cropper: decoding a photo (EXIF orientation applied, huge photos
// scaled down) and drawing the chosen area into the saved 1500×500 JPEG.
import { COVER_OUT, COVER_QUALITY, decodeSize, type Rect } from "./cropMath";

/** Decodes [file] upright (EXIF orientation applied); one with a very long side is decoded smaller. */
export async function decodeCover(file: Blob): Promise<ImageBitmap> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const target = decodeSize({ width: bitmap.width, height: bitmap.height });
  if (target.width === bitmap.width && target.height === bitmap.height) return bitmap;
  bitmap.close();
  return createImageBitmap(file, { imageOrientation: "from-image", resizeWidth: target.width, resizeHeight: target.height, resizeQuality: "high" });
}

/** Draws [rect] of [source] into a canvas of [width]×[height] (the preview, or the saved cover). */
export function drawCrop(canvas: HTMLCanvasElement, source: CanvasImageSource, rect: Rect, width: number, height: number): boolean {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, rect.x, rect.y, rect.width, rect.height, 0, 0, width, height);
  return true;
}

/** The cover as a File: exactly 1500×500 pixels, JPEG at quality 0.85. */
export async function renderCover(source: CanvasImageSource, rect: Rect, name = "cover.jpg"): Promise<File> {
  const canvas = document.createElement("canvas");
  if (!drawCrop(canvas, source, rect, COVER_OUT.width, COVER_OUT.height)) throw new Error("This browser can't crop photos.");
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", COVER_QUALITY));
  if (!blob) throw new Error("Couldn't prepare the photo. Try another.");
  return new File([blob], name, { type: "image/jpeg" });
}
