import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient, type Recipe } from "@etisk-mat/domain";
import { portionNumbersOf } from "./portionNumbers";
import { estimateRecipeNutrientsPerServing } from "./recipeNutrients";

const ingredient = (id: string) =>
  Ingredient.parse({
    id,
    canonicalName: id,
    slug: id,
    category: "annet",
    createdAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-01T00:00:00.000Z",
  });
const kcal = (id: string, value: number) =>
  EvidenceItem.parse({
    id: `ev-${id}`,
    subjectType: "ingredient",
    subjectId: id,
    dimension: "health",
    claim: "Energi",
    value,
    valueUnit: "kcal",
    valueBasis: "per_100g",
    source: {
      id: "src-1",
      sourceType: "manual_entry",
      title: "Testkilde",
      retrievedAt: "2027-01-01T00:00:00.000Z",
    },
    confidence: 0.9,
    retrievedAt: "2027-01-01T00:00:00.000Z",
  });
const line = (ingredientId: string, grams: number) => ({
  ingredientId,
  displayQuantity: grams,
  displayUnit: "g" as const,
  canonicalQuantity: grams,
  canonicalUnit: "g" as const,
  optional: false,
});
const recipe = (...ingredients: ReturnType<typeof line>[]) =>
  ({ id: "r", servings: 2, ingredients }) as unknown as Recipe;
const numbers = (dish: Recipe, evidence: [string, number][]) => {
  const ingredientsById = new Map(["ris", "salt"].map((id) => [id, ingredient(id)]));
  const evidenceByIngredientId = new Map(evidence.map(([id, value]) => [id, [kcal(id, value)]]));
  const nutrients = estimateRecipeNutrientsPerServing({
    recipe: dish,
    ingredientsById,
    evidenceByIngredientId,
  });
  return portionNumbersOf(dish, nutrients, ingredientsById, evidenceByIngredientId);
};

describe("portionNumbersOf", () => {
  it("gir energien per porsjon og linjenes andel av hele retten", () => {
    // 200 g × 350 kcal per 100 g = 700 kcal, delt på to.
    expect(numbers(recipe(line("ris", 200)), [["ris", 350]])).toEqual({
      energyPerServingKcal: 350,
      ingredientContributions: [{ nutrients: { kcal: 700 }, eatenGrams: 200 }],
    });
  });

  it("regner opp en liten mangel, også på linjene", () => {
    // 190 av 200 g er kjent: 190 × 3,5 = 665 kcal, og 665 / 0,95 = 700.
    const { energyPerServingKcal, ingredientContributions } = numbers(
      recipe(line("ris", 190), line("salt", 10)),
      [["ris", 350]],
    );
    expect(energyPerServingKcal).toBe(350);
    expect(ingredientContributions[0]!.nutrients.kcal).toBeCloseTo(700, 6);
    expect(ingredientContributions[1]).toEqual({ nutrients: {}, eatenGrams: 10 });
  });

  it("gir ingen energi når for lite er kjent", () => {
    const { energyPerServingKcal } = numbers(recipe(line("ris", 100), line("salt", 100)), [
      ["ris", 350],
    ]);
    expect(energyPerServingKcal).toBeNull();
  });
});
