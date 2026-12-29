import { describe, expect, it } from "vitest";
import { Ingredient, Recipe } from "@etisk-mat/domain";
import { resolveRecipeMassLines } from "./mass";
import {
  dataMassCoverage,
  meetsMassDataCoverage,
  meetsMassResolutionCoverage,
} from "./massCoverage";

const TS = "2026-12-14T00:00:00.000Z";
const SOURCE = {
  id: "src-1",
  sourceType: "manual_entry",
  title: "Testkilde (fixture)",
  retrievedAt: TS,
  retrievalMethod: "manual",
  reliabilityTier: "unknown",
};

function ing(id: string, name: string): Ingredient {
  return Ingredient.parse({
    id,
    canonicalName: name,
    slug: id,
    category: "annet",
    evidenceIds: [],
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  });
}

function recipeOf(lines: Record<string, unknown>[]): Recipe {
  return Recipe.parse({
    id: "r",
    title: "Test",
    slug: "test",
    servings: 4,
    ingredients: lines,
    steps: ["Kok."],
    source: SOURCE,
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  });
}

const grams = (ingredientId: string, g: number) => ({
  ingredientId,
  displayQuantity: g,
  displayUnit: "g",
  canonicalQuantity: g,
  canonicalUnit: "g",
  optional: false,
});
const counted = (ingredientId: string, n: number) => ({
  ingredientId,
  displayQuantity: n,
  displayUnit: "stk",
  optional: false,
});

describe("felles dekningsgate (ADR 20261214-0rc7)", () => {
  it("dataMassCoverage er andelen av den løste massen med data", () => {
    const basis = {
      unresolvedMassLines: [],
      totalLines: 2,
      resolvedLines: 2,
      totalResolvedMassGrams: 1118,
    };
    expect(dataMassCoverage(basis, 108)).toBeCloseTo(0.0966, 4);
    expect(dataMassCoverage(basis, 0)).toBe(0);
    expect(meetsMassDataCoverage(basis, 108)).toBe(false);
    expect(meetsMassDataCoverage(basis, 1006.2)).toBe(true); // 90 % nøyaktig
  });

  it("et telt laurbærblad uten vekt hindrer ikke dekningen (regel 4ea97974)", () => {
    // Linsesuppe-mønsteret: 6 linjer med masse og ett laurbærblad uten vekt. Linjebasert ville gitt
    // 6/7 = 86 % < 90 %; laurbærbladet tas ut før servering og er neglisjerbart.
    const ingredients = new Map(
      [
        ing("a", "Røde linser"),
        ing("b", "Gulrot"),
        ing("c", "Løk"),
        ing("d", "Olivenolje"),
        ing("e", "Hvitløk"),
        ing("f", "Vann"),
        ing("lb", "Laurbærblad"),
        ing("x", "Sitron"),
      ].map((i) => [i.id, i] as const),
    );
    const lines = ["a", "b", "c", "d", "e", "f"].map((id) => grams(id, 100));
    const withBay = resolveRecipeMassLines(recipeOf([...lines, counted("lb", 1)]), ingredients);
    expect(withBay.unresolvedMassLines).toEqual([
      {
        ingredientId: "lb",
        lineIndex: 6,
        reason: "missing_canonical_mass",
        upperBoundGrams: undefined,
        uncounted: "whole_spice",
      },
    ]);
    expect(meetsMassResolutionCoverage(withBay)).toBe(true);

    // En annen telt vare uten vekt (ikke et helt krydder) teller fortsatt mot dekningen.
    const withLemon = resolveRecipeMassLines(recipeOf([...lines, counted("x", 1)]), ingredients);
    expect(withLemon.unresolvedMassLines[0]?.uncounted).toBeUndefined();
    expect(meetsMassResolutionCoverage(withLemon)).toBe(false);
  });
});
