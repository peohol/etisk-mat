import { describe, expect, it } from "vitest";
import { Ingredient } from "./ingredient";
import { Recipe } from "./recipe";

const baseIngredient = {
  id: "ing-1",
  canonicalName: "Test",
  slug: "test",
  category: "annet",
  evidenceIds: [],
  createdAt: "2026-06-01T00:00:00.000Z",
  updatedAt: "2026-06-01T00:00:00.000Z",
};

const baseRecipe = {
  id: "recipe-1",
  title: "Test",
  slug: "test",
  servings: 1,
  ingredients: [
    {
      ingredientId: "ing-1",
      displayQuantity: 1,
      displayUnit: "g",
      canonicalQuantity: 1,
      canonicalUnit: "g",
    },
  ],
  steps: ["Steg én."],
  source: {
    id: "src-1",
    sourceType: "manual_entry",
    title: "Kilde",
    retrievedAt: "2026-06-01T00:00:00.000Z",
  },
  createdAt: "2026-06-01T00:00:00.000Z",
  updatedAt: "2026-06-01T00:00:00.000Z",
};

describe("publiseringsport (lifecycle)", () => {
  it("defaulter til draft og ikke-eksempeldata", () => {
    const ingredient = Ingredient.parse(baseIngredient);
    expect(ingredient.status).toBe("draft");
    expect(ingredient.isExampleData).toBe(false);
  });

  it("avviser publisert ingrediens uten bevis (kilde)", () => {
    expect(() => Ingredient.parse({ ...baseIngredient, status: "published" })).toThrow();
  });

  it("godtar publisert ingrediens med bevis", () => {
    expect(() =>
      Ingredient.parse({ ...baseIngredient, status: "published", evidenceIds: ["ev-1"] }),
    ).not.toThrow();
  });

  it("avviser publisert eksempeldata (oppskrift)", () => {
    expect(() =>
      Recipe.parse({ ...baseRecipe, status: "published", isExampleData: true }),
    ).toThrow();
  });

  it("godtar publisert oppskrift med kilde (ikke-eksempel)", () => {
    const recipe = Recipe.parse({ ...baseRecipe, status: "published" });
    expect(recipe.status).toBe("published");
  });
});
