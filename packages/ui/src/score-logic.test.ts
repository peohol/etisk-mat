import { describe, expect, it } from "vitest";
import type { Score } from "@etisk-mat/domain";
import {
  BAND_COLORS,
  barFillStyle,
  readableInk,
  scaleColor,
  scoreColor,
  scoreState,
} from "./score-logic";

function makeScore(value: number, confidence = 0.7): Score {
  return {
    dimension: "health",
    value,
    confidence,
    formulaVersion: "test",
    isExampleData: true,
    explanation: { summary: "", factors: [], caveats: [] },
  } as unknown as Score;
}

describe("scaleColor", () => {
  it("treffer ankerfargene eksakt ved 0, 50 og 100", () => {
    expect(scaleColor(0).solid.toLowerCase()).toBe(BAND_COLORS.low.solid.toLowerCase());
    expect(scaleColor(50).solid.toLowerCase()).toBe(BAND_COLORS.mid.solid.toLowerCase());
    expect(scaleColor(100).solid.toLowerCase()).toBe(BAND_COLORS.high.solid.toLowerCase());
  });

  it("interpolerer trinnløst mellom ankerne (verdier som er nær gir ulike, men nære farger)", () => {
    const a = scaleColor(60);
    const b = scaleColor(61);
    // Ingen diskrete trinn: 60 og 61 skal ikke kollapse til samme båndfarge ...
    expect(a.solid).not.toBe(scaleColor(40).solid);
    // ... men nære verdier gir nære (ikke identiske) farger.
    expect(a.solid).not.toBe(b.solid);
  });

  it("klemmer verdier utenfor [0, 100]", () => {
    expect(scaleColor(-20).solid).toBe(scaleColor(0).solid);
    expect(scaleColor(150).solid).toBe(scaleColor(100).solid);
  });

  it("produserer gyldige hex-farger", () => {
    for (const v of [0, 17, 33, 50, 68, 79, 100]) {
      expect(scaleColor(v).solid).toMatch(/^#[0-9a-f]{6}$/);
      expect(scaleColor(v).ink).toMatch(/^#[0-9a-f]{6}$/);
      expect(scaleColor(v).soft).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});

describe("scoreColor", () => {
  it("bruker gradientfargen for skårede verdier", () => {
    const state = scoreState(makeScore(73));
    expect(scoreColor(state).solid.toLowerCase()).toBe(scaleColor(73).solid.toLowerCase());
  });

  it("beholder dempet båndfarge for foreløpige og uvurderte tilstander", () => {
    const prelim = scoreState(makeScore(73, 0.1));
    expect(scoreColor(prelim).solid).toBe(BAND_COLORS.prelim.solid);

    const missing = scoreState(undefined);
    expect(scoreColor(missing).solid).toBe(BAND_COLORS.missing.solid);
  });
});

describe("readableInk", () => {
  it("velger svart symbol mot de fullmettede skala-fargene (best kontrast)", () => {
    // Leire-rød, oker og salvie er alle middels lyse → svart gir best kontrast.
    expect(readableInk(BAND_COLORS.low.solid)).toBe("#000000");
    expect(readableInk(BAND_COLORS.mid.solid)).toBe("#000000");
    expect(readableInk(BAND_COLORS.high.solid)).toBe("#000000");
  });

  it("velger svart over hele den trinnløse skalaen", () => {
    for (const v of [0, 20, 40, 50, 60, 80, 100]) {
      expect(readableInk(scaleColor(v).solid)).toBe("#000000");
    }
  });

  it("velger hvitt symbol mot mørke bakgrunner", () => {
    expect(readableInk("#000000")).toBe("#ffffff");
    expect(readableInk("#222222")).toBe("#ffffff");
  });
});

describe("barFillStyle", () => {
  it("legger gradienten langs hele sporet for skårede verdier", () => {
    const style = barFillStyle(scoreState(makeScore(50)));
    expect(style.backgroundImage).toContain("linear-gradient");
    // Ved verdi 50 fylles halve sporet, så gradienten skaleres til ~200 %.
    expect(style.backgroundSize).toBe("200.00% 100%");
  });

  it("bruker solid gråtone for foreløpige verdier", () => {
    const style = barFillStyle(scoreState(makeScore(50, 0.1)));
    expect(style.background).toBe(BAND_COLORS.prelim.solid);
    expect(style.backgroundImage).toBeUndefined();
  });
});
