import { describe, expect, it } from "vitest";
import {
  centerCropRect,
  ENTITY_IMAGE_MAX_HEIGHT,
  ENTITY_IMAGE_MAX_WIDTH,
  scaledTargetSize,
  sniffImageMimeType,
} from "./image-format";

describe("centerCropRect", () => {
  it("beholder et bilde som allerede er 3:2", () => {
    expect(centerCropRect(3000, 2000)).toEqual({ x: 0, y: 0, width: 3000, height: 2000 });
  });

  it("kutter likt på sidene av et for bredt bilde (panorama)", () => {
    const rect = centerCropRect(4000, 2000);
    expect(rect.height).toBe(2000);
    expect(rect.width).toBe(3000);
    expect(rect.x).toBe(500);
    expect(rect.y).toBe(0);
  });

  it("kutter likt over/under på et for høyt bilde (portrett)", () => {
    const rect = centerCropRect(1200, 2400);
    expect(rect.width).toBe(1200);
    expect(rect.height).toBe(800);
    expect(rect.x).toBe(0);
    expect(rect.y).toBe(800);
  });
});

describe("scaledTargetSize", () => {
  it("skalerer et stort utsnitt ned til maks 1536×1024", () => {
    expect(scaledTargetSize(3000, 2000)).toEqual({
      width: ENTITY_IMAGE_MAX_WIDTH,
      height: ENTITY_IMAGE_MAX_HEIGHT,
    });
  });

  it("oppskalerer aldri et lite utsnitt", () => {
    expect(scaledTargetSize(600, 400)).toEqual({ width: 600, height: 400 });
  });

  it("holder eksakt 3:2 også ved skjeve inputmål", () => {
    const size = scaledTargetSize(1537, 1025);
    expect(size.width / size.height).toBeCloseTo(1.5, 2);
    expect(size.width).toBeLessThanOrEqual(ENTITY_IMAGE_MAX_WIDTH);
    expect(size.height).toBeLessThanOrEqual(ENTITY_IMAGE_MAX_HEIGHT);
  });
});

describe("sniffImageMimeType", () => {
  it("gjenkjenner JPEG", () => {
    expect(sniffImageMimeType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
  });

  it("gjenkjenner PNG", () => {
    expect(
      sniffImageMimeType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])),
    ).toBe("image/png");
  });

  it("gjenkjenner WebP", () => {
    const bytes = new Uint8Array(16);
    const set = (offset: number, text: string) => {
      for (let i = 0; i < text.length; i += 1) bytes[offset + i] = text.charCodeAt(i);
    };
    set(0, "RIFF");
    set(8, "WEBP");
    expect(sniffImageMimeType(bytes)).toBe("image/webp");
  });

  it("avviser alt annet (f.eks. SVG/tekst/PDF)", () => {
    const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>");
    expect(sniffImageMimeType(svg)).toBeNull();
    expect(sniffImageMimeType(new TextEncoder().encode("%PDF-1.4"))).toBeNull();
    expect(sniffImageMimeType(new Uint8Array([]))).toBeNull();
  });
});
