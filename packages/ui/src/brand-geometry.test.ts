import { describe, expect, it } from "vitest";
import { BRAND_MARK_DEFAULTS, buildUModule, uModuleMirror } from "./brand-geometry";

describe("buildUModule", () => {
  it("reproduserer nøyaktig formen BrandMark er tegnet med (standard, t=50)", () => {
    const geom = buildUModule({ thickness: BRAND_MARK_DEFAULTS.thickness });
    expect(geom.paths).toEqual([
      "M 0 -25 A 100 100 0 0 0 0 175 L 0 125 A 50 50 0 0 1 0 25 Z",
      "M 0 125 A 100 100 0 0 0 0 325 L 0 275 A 50 50 0 0 1 0 175 Z",
    ]);
    expect(geom.rects).toEqual([
      { x: -0.75, y: -25, width: 150.75, height: 50 },
      { x: -0.75, y: 125, width: 150.75, height: 50 },
      { x: -0.75, y: 275, width: 151.5, height: 50 },
    ]);
    expect(geom.circles).toEqual([
      { cx: 150, cy: 0, r: 25 },
      { cx: 150, cy: 150, r: 25 },
    ]);
  });

  it("holder svingens ytre radius konstant; det er linjene som blir tykkere", () => {
    const thin = buildUModule({ thickness: 50 });
    const thick = buildUModule({ thickness: 90 });
    // Endekappenes radius = halve tykkelsen, og de flyttes innover når tykkelsen øker
    // (spacing = diameter − tykkelse), mens svingens ytre radius (100) holdes konstant.
    expect(thin.circles).toEqual([
      { cx: 150, cy: 0, r: 25 },
      { cx: 150, cy: 150, r: 25 },
    ]);
    expect(thick.circles).toEqual([
      { cx: 150, cy: 0, r: 45 },
      { cx: 150, cy: 110, r: 45 },
    ]);
    // Den indre svingen krymper, men forblir positiv ved maks tykkelse.
    expect(thick.paths[0]).toContain("A 10 10");
  });
});

describe("uModuleMirror", () => {
  it("følger tykkelsen via 4 × spacing", () => {
    expect(uModuleMirror({ thickness: 50 })).toBe("matrix(-1 0 0 -1 300 600)");
    expect(uModuleMirror({ thickness: 90 })).toBe("matrix(-1 0 0 -1 300 440)");
  });
});
