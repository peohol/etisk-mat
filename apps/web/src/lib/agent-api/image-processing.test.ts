import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { toEntityImageFile } = await import("./image-processing");

async function received(width: number, height: number) {
  const bytes = await sharp({ create: { width, height, channels: 3, background: "#7a9" } })
    .withExif({ IFD0: { Copyright: "skal-ikke-med" } })
    .png()
    .toBuffer();
  return { bytes, mimeType: "image/png", width, height, sha256: "a".repeat(64) } as const;
}

describe("toEntityImageFile", () => {
  it.each([
    // [bredde, høyde] inn → ut. Utsnittet er 3:2 fra midten og høyst 1536 × 1024.
    [1536, 1024, 1536, 1024],
    [3000, 3000, 1536, 1024],
    [1200, 1600, 1200, 800],
  ])("%i × %i blir %i × %i WebP uten metadata", async (width, height, outWidth, outHeight) => {
    const file = await toEntityImageFile(await received(width, height));
    const meta = await sharp(file!.bytes).metadata();
    expect(file).toMatchObject({ width: outWidth, height: outHeight });
    expect(meta).toMatchObject({ format: "webp", width: outWidth, height: outHeight });
    expect(meta.exif).toBeUndefined();
  });

  it("avviser et bilde som ville blitt uskarpt", async () => {
    expect(await toEntityImageFile(await received(800, 800))).toBeNull();
  });
});
