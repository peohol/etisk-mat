import { describe, expect, it } from "vitest";
import { correctedPerServing, roundingRatio } from "./rounded-portion";

describe("roundingRatio", () => {
  it("er forholdet mellom avrundet og eksakt mengde", () => {
    // 166,6 → 170 (2 gjeldende siffer): forhold 170/166,6.
    expect(roundingRatio(166.6)).toBeCloseTo(170 / 166.6, 6);
    // Tall som allerede er «pent» gir forhold 1.
    expect(roundingRatio(250)).toBe(1);
  });

  it("gir 1 når det ikke er noe å avrunde", () => {
    expect(roundingRatio(undefined)).toBe(1);
    expect(roundingRatio(null)).toBe(1);
    expect(roundingRatio(0)).toBe(1);
  });
});

describe("correctedPerServing", () => {
  it("uten avrunding tilsvarer base/porsjoner × energiskala", () => {
    // (1/4) × (100+200) = 75.
    expect(correctedPerServing([100, 200], [1, 1], 1, 4)).toBeCloseTo(75, 6);
    // Energiskala 2 dobler.
    expect(correctedPerServing([100, 200], [1, 1], 2, 4)).toBeCloseTo(150, 6);
  });

  it("vekter hvert linjebidrag med linjens avrundingsforhold", () => {
    // (1/4) × (100×1,02 + 200×1) = (1/4) × 302 = 75,5.
    expect(correctedPerServing([100, 200], [1.02, 1], 1, 4)).toBeCloseTo(75.5, 6);
  });

  it("hopper over linjer uten bidrag (undefined)", () => {
    expect(correctedPerServing([100, undefined, 200], [1, 5, 1], 1, 4)).toBeCloseTo(75, 6);
  });

  it("0 porsjoner gir 0", () => {
    expect(correctedPerServing([100], [1], 1, 0)).toBe(0);
  });
});
