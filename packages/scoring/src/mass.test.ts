import { describe, expect, it } from "vitest";
import type { Ingredient, Recipe, RecipeIngredient } from "@etisk-mat/domain";
import {
  estimateRecipeTotalMassGrams,
  resolveIngredientMassGrams,
  resolveRecipeIngredientMasses,
} from "./index";

const TS = "2026-06-01T00:00:00.000Z";

function makeIngredient(id: string, densityGramPerMl?: number): Ingredient {
  return {
    id,
    canonicalName: id,
    slug: id,
    category: "annet",
    ...(densityGramPerMl !== undefined ? { densityGramPerMl } : {}),
    evidenceIds: [],
    status: "draft",
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  };
}

function makeLine(
  ingredientId: string,
  canonicalUnit: "g" | "ml",
  canonicalQuantity: number,
): RecipeIngredient {
  return {
    ingredientId,
    displayQuantity: canonicalQuantity,
    displayUnit: canonicalUnit,
    canonicalQuantity,
    canonicalUnit,
    optional: false,
  };
}

function makeRecipe(lines: RecipeIngredient[]): Recipe {
  return {
    id: "recipe-1",
    title: "Testoppskrift",
    slug: "testoppskrift",
    servings: 2,
    ingredients: lines,
    steps: ["Bland alt sammen."],
    source: {
      id: "src-1",
      sourceType: "manual_entry",
      title: "Testkilde",
      retrievedAt: TS,
      retrievalMethod: "manual",
      reliabilityTier: "unknown",
    },
    scores: [],
    tags: [],
    status: "draft",
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  };
}

describe("resolveIngredientMassGrams", () => {
  it("g → g: returnerer canonicalQuantity direkte", () => {
    const result = resolveIngredientMassGrams(makeLine("ing-1", "g", 120), makeIngredient("ing-1"));
    expect(result.ok).toBe(true);
    expect(result.grams).toBe(120);
    expect(result.reason).toBeUndefined();
    expect(result.ingredientId).toBe("ing-1");
    expect(result.assumptions.length).toBeGreaterThan(0);
  });

  it("ml + tetthet → g: multipliserer med densityGramPerMl", () => {
    const result = resolveIngredientMassGrams(
      makeLine("ing-1", "ml", 200),
      makeIngredient("ing-1", 1.03),
    );
    expect(result.ok).toBe(true);
    expect(result.grams).toBeCloseTo(206, 6);
  });

  it("ml uten tetthet → missing_density (kaster ikke)", () => {
    const result = resolveIngredientMassGrams(makeLine("ing-1", "ml", 200), makeIngredient("ing-1"));
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("missing_density");
    expect(result.grams).toBeUndefined();
    expect(result.assumptions.length).toBeGreaterThan(0);
  });
});

describe("resolveRecipeIngredientMasses", () => {
  it("manglende ingrediens → missing_ingredient", () => {
    const recipe = makeRecipe([makeLine("ing-x", "g", 50)]);
    const results = resolveRecipeIngredientMasses(recipe, new Map());
    expect(results).toHaveLength(1);
    expect(results[0]?.ok).toBe(false);
    expect(results[0]?.reason).toBe("missing_ingredient");
    expect(results[0]?.ingredientId).toBe("ing-x");
  });

  it("bevarer rekkefølge og kobler riktig ingrediens", () => {
    const recipe = makeRecipe([makeLine("a", "g", 10), makeLine("b", "ml", 20)]);
    const byId = new Map<string, Ingredient>([
      ["a", makeIngredient("a")],
      ["b", makeIngredient("b", 2)],
    ]);
    const results = resolveRecipeIngredientMasses(recipe, byId);
    expect(results.map((r) => r.ingredientId)).toEqual(["a", "b"]);
    expect(results[0]?.grams).toBe(10);
    expect(results[1]?.grams).toBeCloseTo(40, 6);
  });
});

describe("estimateRecipeTotalMassGrams", () => {
  it("summerer når alt kan løses (ok = true)", () => {
    const recipe = makeRecipe([makeLine("a", "g", 100), makeLine("b", "ml", 50)]);
    const byId = new Map<string, Ingredient>([
      ["a", makeIngredient("a")],
      ["b", makeIngredient("b", 1.2)],
    ]);
    const estimate = estimateRecipeTotalMassGrams(recipe, byId);
    expect(estimate.ok).toBe(true);
    expect(estimate.totalGrams).toBeCloseTo(160, 6);
    expect(estimate.resolvedCount).toBe(2);
    expect(estimate.totalCount).toBe(2);
    expect(estimate.unresolved).toHaveLength(0);
  });

  it("gir delsum og ok = false når noen ingredienser mangler tetthet", () => {
    const recipe = makeRecipe([
      makeLine("a", "g", 100),
      makeLine("b", "ml", 100),
      makeLine("c", "ml", 50),
    ]);
    const byId = new Map<string, Ingredient>([
      ["a", makeIngredient("a")],
      ["b", makeIngredient("b", 1)],
      ["c", makeIngredient("c")], // mangler tetthet
    ]);
    const estimate = estimateRecipeTotalMassGrams(recipe, byId);
    expect(estimate.ok).toBe(false);
    expect(estimate.totalGrams).toBeCloseTo(200, 6); // 100 g + 100 ml*1 g/ml; c utelatt
    expect(estimate.resolvedCount).toBe(2);
    expect(estimate.totalCount).toBe(3);
    expect(estimate.unresolved).toHaveLength(1);
    expect(estimate.unresolved[0]?.ingredientId).toBe("c");
    expect(estimate.unresolved[0]?.reason).toBe("missing_density");
  });
});
