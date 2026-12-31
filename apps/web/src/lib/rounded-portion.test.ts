import { describe, expect, it } from "vitest";
import { correctedPerServing, per100gFactor } from "./rounded-portion";

describe("correctedPerServing", () => {
  it("uten avrunding tilsvarer base/porsjoner × energiskala", () => {
    // (1/4) × (100+200) = 75.
    expect(correctedPerServing([100, 200], [1, 1], 1, 4)).toBeCloseTo(75, 6);
    // Energiskala 2 dobler.
    expect(correctedPerServing([100, 200], [1, 1], 2, 4)).toBeCloseTo(150, 6);
  });

  it("vekter hvert linjebidrag med linjens faktor", () => {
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

describe("per100gFactor", () => {
  it("er 1 når alt øker like mye", () => {
    expect(per100gFactor([10, 20], [100, 300], [1.1, 1.1])).toBeCloseTo(1, 9);
  });

  it("følger blandingen når en linje øker mer enn de andre", () => {
    // Verdien går fra 30 til 40, vekten fra 400 til 500: (40/30) / (500/400).
    expect(per100gFactor([10, 20], [100, 300], [2, 1])).toBeCloseTo(40 / 30 / (500 / 400), 9);
  });

  it("er 1 for en verdi retten ikke har", () => {
    expect(per100gFactor([undefined, 0], [100, 300], [1, 1])).toBe(1);
  });
});
