import { describe, expect, it } from "vitest";
import { lightness, PALETTES, resolveTones } from "./colors";
import { FAMILY_IDS, isWide, loadDrawing, MAIN_MOTIFS, motifsIn, type Drawing } from "./drawings";
import { groupRuns } from "./Illustration";
import { crc32, zip } from "./zip";

const every = FAMILY_IDS.flatMap((family) => motifsIn(family).map((motif) => ({ family, motif })));

describe("tegningene", () => {
  it.each(every)(
    "$family/$motif finnes, og bruker bare farger som er med i palettene",
    async ({ family, motif }) => {
      const drawing = (await loadDrawing(family, motif)) as Drawing;
      expect(drawing.viewBox).toBe(isWide(motif) ? "0 0 960 240" : "0 0 320 240");
      const tones = new Set(Object.keys(PALETTES.natur.tones));
      expect(drawing.layers.filter(({ tone }) => !tones.has(tone))).toEqual([]);
      expect(drawing.layers.filter(({ d }) => !/^m/i.test(d) || /NaN/.test(d))).toEqual([]);
    },
  );

  it("har ni egne motiver i hver retning", () => {
    for (const family of FAMILY_IDS)
      expect(motifsIn(family)).toEqual(expect.arrayContaining(MAIN_MOTIFS));
    expect(MAIN_MOTIFS).toHaveLength(9);
  });

  it("holder lag som beveger seg sammen, i én gruppe", async () => {
    for (const { family, motif } of every.filter(({ motif }) => MAIN_MOTIFS.includes(motif))) {
      const { layers } = (await loadDrawing(family, motif)) as Drawing;
      const parts = groupRuns(layers).flatMap(({ part }) => part ?? []);
      expect(new Set(parts).size, `${family}/${motif}`).toBe(parts.length);
    }
  });
});

describe("fargene", () => {
  it("gir fargene uendret når ingenting er valgt", () => {
    expect(resolveTones({ palette: "natur", range: "full", saturation: 100 })).toEqual(
      PALETTES.natur.tones,
    );
  });

  it("blir grå uten fargestyrke, og beholder hvor lyse de er", () => {
    const tones = resolveTones({ palette: "natur", range: "full", saturation: 0 });
    expect(tones.fjord).toMatch(/^#(..)\1\1$/);
    expect(lightness(tones.fjord)).toBeCloseTo(lightness(PALETTES.natur.tones.fjord), 1);
  });

  it("skiller fortsatt lyst fra mørkt med én farge", () => {
    const tones = resolveTones({ palette: "natur", range: "mono", saturation: 100 });
    expect(lightness(tones.kantarell)).toBeGreaterThan(lightness(tones.rodbete) + 0.2);
  });
});

describe("zip", () => {
  it("regner ut kontrollsummen etter standarden", () => {
    // Fasit: kontrollverdien for CRC-32 av teksten «123456789».
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("legger filene etter hverandre med innholdsliste til slutt", () => {
    const bytes = zip([
      { name: "a.svg", text: "<svg/>" },
      { name: "høst.svg", text: "<svg></svg>" },
    ]);
    const view = new DataView(bytes.buffer);
    const end = bytes.length - 22;
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    expect(view.getUint32(view.getUint32(end + 16, true), true)).toBe(0x02014b50);
  });
});
