import { describe, expect, it } from "vitest";
import { SMALL_VOLUME_ML_THRESHOLD } from "@etisk-mat/domain";
import { canCycleSmallVolume, effectiveDisplayUnit, isVolumeUnit } from "./ingredient-units";

describe("canCycleSmallVolume", () => {
  it("tillater veksling for små volum (< 60 ml)", () => {
    expect(canCycleSmallVolume(15)).toBe(true);
    expect(canCycleSmallVolume(59.9)).toBe(true);
  });

  it("nekter veksling ved/over terskelen (≥ 60 ml = bare ml)", () => {
    expect(canCycleSmallVolume(SMALL_VOLUME_ML_THRESHOLD)).toBe(false);
    expect(canCycleSmallVolume(200)).toBe(false);
  });

  it("nekter veksling når ml er ukjent (ikke-volum-linje)", () => {
    expect(canCycleSmallVolume(undefined)).toBe(false);
  });
});

describe("isVolumeUnit", () => {
  it("kjenner igjen ml/ts/ss, ikke g/stk/undefined", () => {
    expect(["ml", "ts", "ss"].every(isVolumeUnit)).toBe(true);
    expect(isVolumeUnit("g")).toBe(false);
    expect(isVolumeUnit("stk")).toBe(false);
    expect(isVolumeUnit(undefined)).toBe(false);
  });
});

describe("effectiveDisplayUnit", () => {
  it("lar ikke-volum-enheter (g/stk) stå uendret", () => {
    expect(effectiveDisplayUnit("g", undefined, undefined)).toBe("g");
    expect(effectiveDisplayUnit("stk", undefined, "ml")).toBe("stk");
  });

  it("lite volum: bruker valgt volumenhet, ellers grunnenheten", () => {
    expect(effectiveDisplayUnit("ml", 15, "ts")).toBe("ts");
    expect(effectiveDisplayUnit("ml", 15, undefined)).toBe("ml");
    expect(effectiveDisplayUnit("ts", 10, undefined)).toBe("ts");
  });

  it("stort volum: alltid ml – også for skje-authored linjer skalert ≥ 60 ml (Codex P2)", () => {
    // «1 ss» × 4 = 60 ml ⇒ ml, ikke «4 ss».
    expect(effectiveDisplayUnit("ss", 60, undefined)).toBe("ml");
    expect(effectiveDisplayUnit("ml", 200, "ts")).toBe("ml");
  });

  it("ignorerer et ikke-volum valgt enhet for et lite volum (faller til grunnenhet)", () => {
    expect(effectiveDisplayUnit("ml", 15, "g")).toBe("ml");
  });
});
