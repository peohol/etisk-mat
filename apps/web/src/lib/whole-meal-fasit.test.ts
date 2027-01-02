import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { RecipeIngredient } from "@etisk-mat/domain";
import { FASIT_DIR, committedRecipeView, committedSiteRecipes } from "@/lib/committed-basis";
import type { IngredientContribution } from "@/lib/recipe-data";
import { PER_SERVING_DISPLAY_ROUNDING } from "@/lib/recipe-fasit";

/**
 * Uavhengig fasit for hele måltider (docs/scoring/fasit/hele-maltider/README.md): retten med standardtilbehøret, regnet for
 * hånd fra kildetallene. Tilbehøret legges inn som vanlige linjer, slik reglene sier at det skal regnes.
 */
const MEASURES = ["kcal", "g_protein", "kg_co2e", "nok", "welfare"] as const;
interface FasitMeal {
  recipeSlug: string;
  servings: number;
  additions: { ingredientId: string; gramsPerServing: number }[];
  perServing: Record<(typeof MEASURES)[number], { value: number; calculation: string }>;
}
const fasit = JSON.parse(readFileSync(`${FASIT_DIR}hele-maltider/hele-maltider.json`, "utf8")) as {
  tolerance: { relative: number };
  welfareTolerance: number;
  meals: FasitMeal[];
};
/** Prisen vises avrundet til 0,1 kr, som i fasiten for hver rett. */
const displayRounding = (measure: (typeof MEASURES)[number]): number =>
  measure === "nok" ? (PER_SERVING_DISPLAY_ROUNDING.nok ?? 0) : 0;
const recipes = new Map(committedSiteRecipes().map((recipe) => [recipe.slug, recipe]));

describe("uavhengig fasit for hele måltider", () => {
  it.each(fasit.meals.map((meal) => [meal.recipeSlug, meal] as const))(
    "appen regner %s med tilbehør som fasiten",
    (slug, { additions, servings, perServing }) => {
      const recipe = recipes.get(slug)!;
      expect(recipe.servings).toBe(servings);
      const lines = additions.map(({ ingredientId, gramsPerServing }): RecipeIngredient => {
        const grams = gramsPerServing * servings;
        return {
          ingredientId,
          displayQuantity: grams,
          displayUnit: "g",
          canonicalQuantity: grams,
          canonicalUnit: "g",
          optional: false,
        };
      });
      const view = committedRecipeView({
        ...recipe,
        ingredients: [...recipe.ingredients, ...lines],
      });
      const perPerson = (amountOf: (line: IngredientContribution) => number | undefined) =>
        view.ingredientContributions.reduce((sum, line) => sum + (amountOf(line) ?? 0), 0) /
        servings;
      const actual = {
        kcal: view.energyPerServingKcal!,
        g_protein: perPerson(({ nutrients }) => nutrients.g_protein),
        kg_co2e: perPerson(({ environment }) => environment.kg_co2e),
        nok: view.pricePerServingNok!,
        welfare: view.scores.find(({ dimension }) => dimension === "welfare")!.value!,
      };
      for (const measure of MEASURES) {
        const { value, calculation } = perServing[measure];
        const allowed =
          measure === "welfare"
            ? fasit.welfareTolerance
            : Math.max(value * fasit.tolerance.relative, displayRounding(measure));
        expect(
          Math.abs(actual[measure] - value),
          `${measure}: ${actual[measure]} mot ${calculation}`,
        ).toBeLessThanOrEqual(allowed);
      }
    },
  );
});
