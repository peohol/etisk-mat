import { describe, expect, it } from "vitest";
import { Score, type Ingredient, type Recipe } from "@etisk-mat/domain";
import {
  ethicsScore,
  environmentScore,
  hedonismScore,
  scoreRecipe,
  welfareScore,
} from "./index";
import type { IngredientScoringInput, RecipeScoringInput } from "./index";

const ingredient: Ingredient = {
  id: "ing-1",
  canonicalName: "Testingrediens",
  slug: "testingrediens",
  category: "annet",
  evidenceIds: [],
  status: "draft",
  isExampleData: true,
  createdAt: "2026-06-01T00:00:00.000Z",
  updatedAt: "2026-06-01T00:00:00.000Z",
};

const recipe: Recipe = {
  id: "recipe-1",
  title: "Testoppskrift",
  slug: "testoppskrift",
  servings: 2,
  ingredients: [
    {
      ingredientId: "ing-1",
      displayQuantity: 100,
      displayUnit: "g",
      canonicalQuantity: 100,
      canonicalUnit: "g",
      optional: false,
    },
  ],
  equipment: [],
  preparationSteps: [],
  cookingSteps: [],
  steps: ["Bland alt sammen."],
  source: {
    id: "src-1",
    sourceType: "manual_entry",
    title: "Testkilde",
    retrievedAt: "2026-06-01T00:00:00.000Z",
    retrievalMethod: "manual",
    reliabilityTier: "unknown",
  },
  scores: [],
  tags: [],
  status: "draft",
  isExampleData: true,
  createdAt: "2026-06-01T00:00:00.000Z",
  updatedAt: "2026-06-01T00:00:00.000Z",
};

const ingredientInput: IngredientScoringInput = { ingredient, evidence: [] };

describe("ingrediens-skårer (placeholder)", () => {
  const fns = [environmentScore, welfareScore, ethicsScore, hedonismScore];

  it("returnerer gyldige, eksempel-merkede skårer", () => {
    for (const fn of fns) {
      const score = fn(ingredientInput);
      // Output skal alltid validere mot domeneskjemaet.
      expect(() => Score.parse(score)).not.toThrow();
      expect(score.subjectType).toBe("ingredient");
      expect(score.subjectId).toBe("ing-1");
      expect(score.isExampleData).toBe(true);
      expect(score.formulaVersion).toContain("placeholder");
      expect(score.value).toBeGreaterThanOrEqual(0);
      expect(score.value).toBeLessThanOrEqual(100);
      expect(score.confidence).toBeGreaterThanOrEqual(0);
      expect(score.confidence).toBeLessThanOrEqual(1);
    }
  });
});

describe("scoreRecipe (placeholder)", () => {
  const input: RecipeScoringInput = {
    recipe,
    ingredients: [{ recipeIngredient: recipe.ingredients[0]!, ingredient, evidence: [] }],
  };

  it("gir eksempel-skårer for fem dimensjoner", () => {
    const scores = scoreRecipe(input);
    expect(scores).toHaveLength(5);
    for (const score of scores) {
      expect(() => Score.parse(score)).not.toThrow();
      expect(score.subjectType).toBe("recipe");
      expect(score.subjectId).toBe("recipe-1");
      expect(score.isExampleData).toBe(true);
    }
  });
});
