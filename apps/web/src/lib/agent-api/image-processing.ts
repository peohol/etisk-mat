import "server-only";
import sharp from "sharp";
import { centerCropRect, ENTITY_IMAGE_MIN_WIDTH, scaledTargetSize } from "@/lib/image-format";
import type { ReceivedImage } from "./chatgpt-image-transfer";

const WEBP_QUALITY = 82;

/**
 * Gjør et mottatt bilde om til standardformatet (ADR 0150): beskåret til 3:2 fra midten, høyst 1536 × 1024 og
 * WebP. Metadata fra originalen følger ikke med. `null` når utsnittet er for lite til å vises skarpt.
 */
export async function toEntityImageFile(
  image: ReceivedImage,
): Promise<{ bytes: Buffer; width: number; height: number } | null> {
  const crop = centerCropRect(image.width, image.height);
  if (crop.width < ENTITY_IMAGE_MIN_WIDTH) return null;
  const target = scaledTargetSize(crop.width, crop.height);
  const bytes = await sharp(image.bytes)
    .autoOrient()
    .extract({ left: crop.x, top: crop.y, width: crop.width, height: crop.height })
    .resize(target.width, target.height)
    .webp({ quality: WEBP_QUALITY })
    .toBuffer();
  return { bytes, ...target };
}
