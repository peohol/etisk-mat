import { describe, expect, it } from "vitest";
import { SMALL_VOLUME_ML_THRESHOLD } from "@etisk-mat/domain";
import { canCycleSmallVolume } from "./ingredient-units";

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
