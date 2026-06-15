import { describe, expect, it } from "vitest";
import { aggregateRecipePriceRange } from "./price-range";

describe("aggregateRecipePriceRange", () => {
  it("summerer båndene per porsjon (skalert fra hovedtallet)", () => {
    // Linje 1: hovedtall 2 kr/porsj ved 20 kr/kg; bånd 10–40 → 1–4 kr.
    // Linje 2: hovedtall 3 kr/porsj ved 30 kr/kg; bånd 30–60 → 3–6 kr.
    const range = aggregateRecipePriceRange(
      [
        { nokPerKg: 20, costPerServingNok: 2 },
        { nokPerKg: 30, costPerServingNok: 3 },
      ],
      [
        { nokPerKgLow: 10, nokPerKgHigh: 40 },
        { nokPerKgLow: 30, nokPerKgHigh: 60 },
      ],
    );
    expect(range).toMatchObject({ lowNok: 4, highNok: 10, hasBand: true });
  });

  it("ingredienser uten bånd bidrar med hovedtallet i begge ender", () => {
    const range = aggregateRecipePriceRange(
      [
        { nokPerKg: 20, costPerServingNok: 2 },
        { nokPerKg: 30, costPerServingNok: 3 },
      ],
      [{ nokPerKgLow: 10, nokPerKgHigh: 40 }, {}],
    );
    // Linje 1: 1–4; linje 2 (uten bånd): 3–3 → 4–7.
    expect(range).toMatchObject({ lowNok: 4, highNok: 7, hasBand: true });
  });

  it("uten noen bånd blir spennet lik hovedtallet (hasBand=false)", () => {
    const range = aggregateRecipePriceRange([{ nokPerKg: 20, costPerServingNok: 2 }], [{}]);
    expect(range).toEqual({ lowNok: 2, highNok: 2, hasBand: false });
  });

  it("tom liste → undefined", () => {
    expect(aggregateRecipePriceRange([], [])).toBeUndefined();
  });
});
