import { createHash } from "node:crypto";
import type { MealAddition } from "@etisk-mat/domain";
import type { RecipeView } from "@/lib/recipe-data";

/* Retten slik den var da den ble laget. Historikken skal ikke endre seg når oppskriften, prisen eller formlene gjør
   det, og dette kan ikke gjenskapes i ettertid. */

export interface RecipeSnapshot {
  fingerprint: string;
  recipeId: string;
  content: Record<string, unknown>;
}

/** Det som er regnet ut av ingrediensene. */
const calculated = (view: RecipeView) => ({
  ingredients: view.ingredientContributions,
  allergens: view.allergens,
  diet: view.diet,
  nutritionRows: view.nutritionRows,
  nutritionComplete: view.nutritionComplete,
  environmentRows: view.environmentRows,
  environmentComplete: view.environmentComplete,
  pricePerServingNok: view.pricePerServingNok,
  priceRangeLowNok: view.priceRangeLowNok,
  priceRangeHighNok: view.priceRangeHighNok,
  priceComplete: view.priceComplete,
  scores: view.scores.map(({ dimension, value, confidence, formulaVersion, dataVersion }) => ({
    dimension,
    value,
    confidence,
    formulaVersion,
    dataVersion,
  })),
});

/**
 * Samme innhold gir samme fingeravtrykk, så en rett lagres bare én gang per versjon. `meal` er retten og tilbehøret den ble
 * laget med.
 */
export function recipeSnapshot(
  view: RecipeView,
  meal?: { additions: readonly MealAddition[]; view: RecipeView },
): RecipeSnapshot {
  const content = {
    id: view.id,
    slug: view.slug,
    title: view.title,
    servings: view.servings,
    totalTimeMinutes: view.totalTimeMinutes,
    menuFacts: view.menuFacts,
    categories: view.categories,
    ...calculated(view),
    ...(meal
      ? {
          meal: {
            sides: meal.additions.map(({ side, grams }) => ({ side, grams })),
            ...calculated(meal.view),
          },
        }
      : {}),
  };
  return {
    fingerprint: createHash("sha256").update(JSON.stringify(content)).digest("hex"),
    recipeId: view.id,
    content,
  };
}
