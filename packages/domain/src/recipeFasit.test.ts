import { describe, expect, it } from "vitest";
import { RecipeFasit, allowedDeviation, isFasitMissing, isWithinTolerance } from "./recipeFasit";

const minimal = {
  recipeSlug: "tzatziki",
  preparedBy: "test",
  sources: ["Matvaretabellen"],
  servings: 4,
  tolerance: { relative: 0.01 },
  lines: [
    {
      line: {
        ingredientId: "ing-mvt-dill",
        displayQuantity: 1,
        displayUnit: "ss",
        canonicalQuantity: 15,
        canonicalUnit: "ml",
      },
      grams: { value: 1.8, source: "MVT 06.120: 1 dl = 12 g", calculation: "15 ml × 0,12 g/ml" },
    },
  ],
};

describe("RecipeFasit", () => {
  it("godtar en fasit med kilde og utregning for hver verdi", () => {
    const fasit = RecipeFasit.parse({
      ...minimal,
      perServing: {
        kcal: { value: 142, source: "MVT", calculation: "sum ÷ 4" },
        nok: { missing: true, reason: "ingen pris" },
      },
      completeness: { price: false },
    });
    expect(fasit.lines).toHaveLength(1);
    expect(isFasitMissing(fasit.perServing!.nok!)).toBe(true);
  });

  it("avviser en verdi uten kilde eller utregning", () => {
    const utenUtregning = structuredClone(minimal) as Record<string, unknown>;
    (utenUtregning.lines as { grams: Record<string, unknown> }[])[0]!.grams = {
      value: 1.8,
      source: "MVT",
    };
    expect(RecipeFasit.safeParse(utenUtregning).success).toBe(false);
  });

  it("kjent avvik krever en sak og en forklaring", () => {
    const withKnown = (knownDeviation: unknown) =>
      RecipeFasit.safeParse({
        ...minimal,
        perServing: { nok: { missing: true, reason: "lav dekning", knownDeviation } },
        completeness: { environment: { complete: true, knownDeviation } },
      }).success;
    expect(withKnown({ issue: "#621", description: "appen viser delsum" })).toBe(true);
    expect(withKnown({ issue: "621", description: "appen viser delsum" })).toBe(false);
    expect(withKnown({ issue: "#621" })).toBe(false);
  });

  it("avviser ukjente verdinøkler og toleranse uten tall", () => {
    expect(
      RecipeFasit.safeParse({
        ...minimal,
        perServing: { kalorier: { value: 1, source: "x", calculation: "y" } },
      }).success,
    ).toBe(false);
    expect(RecipeFasit.safeParse({ ...minimal, tolerance: {} }).success).toBe(false);
  });
});

describe("toleranse", () => {
  it("bruker det største av relativt og absolutt avvik", () => {
    expect(allowedDeviation(200, { relative: 0.01 })).toBeCloseTo(2);
    expect(allowedDeviation(2, { relative: 0.01, absolute: 0.05 })).toBeCloseTo(0.05);
    expect(isWithinTolerance(100, 101, { relative: 0.01 })).toBe(true);
    expect(isWithinTolerance(100, 101.5, { relative: 0.01 })).toBe(false);
    expect(isWithinTolerance(3.8, 3.75, { absolute: 0.05 })).toBe(true);
  });
});
