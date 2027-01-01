import {
  MENU_SCORE_DIMENSIONS,
  type IngredientPreferences,
  type MenuRecipe,
  type MenuRequirement,
  type MenuScoreDimension,
} from "@etisk-mat/domain";
import { scoreState } from "@etisk-mat/ui";
import type { RecipeView } from "@/lib/recipe-data";

/* Fra nettstedets oppskrifter og brukerens matprofil til det `checkMenu` og menymotoren regner med. Felles for appen og
   brukerens KI-agent, så samme rett vurderes likt begge steder. */

/**
 * Prisen per porsjon. Den er fullstendig når alt med oppgitt mengde har pris, som i «Mest for pengene»: salt etter smak har
 * ingen pris å savne.
 */
export function recipePrice(
  view: RecipeView,
  factor = 1,
): { low: number; high: number; complete: boolean } | null {
  const { pricePerServingNok: central, priceRangeLowNok, priceRangeHighNok } = view;
  if (central === undefined) return null;
  return {
    low: (priceRangeLowNok ?? central) * factor,
    high: (priceRangeHighNok ?? central) * factor,
    complete: view.comparablePriceNok !== undefined,
  };
}

/** Det brukeren har lagret at hen unngår, som krav. Hele varegrupper er et ønske, for de styrer bytter. */
export function profileRequirements(
  preferences: Pick<
    IngredientPreferences,
    "excludedAllergens" | "excludedIngredientIds" | "excludedCategories"
  >,
): MenuRequirement[] {
  const label = "Fra matprofilen";
  const { excludedAllergens, excludedIngredientIds, excludedCategories } = preferences;
  return [
    ...(excludedAllergens.length > 0
      ? [{ kind: "avoid_allergens", level: "krav", label, allergens: excludedAllergens } as const]
      : []),
    ...(excludedIngredientIds.length > 0
      ? [
          {
            kind: "avoid_ingredients",
            level: "krav",
            label,
            ingredientIds: excludedIngredientIds,
          } as const,
        ]
      : []),
    ...(excludedCategories.length > 0
      ? [
          {
            kind: "avoid_ingredient_categories",
            level: "onske",
            label,
            categories: excludedCategories,
          } as const,
        ]
      : []),
  ];
}

/** Oppskriften slik kontrollen og menymotoren trenger den. `factor` er hvor mye mat en porsjon er, mot oppskriftens egen. */
export function toMenuRecipe(view: RecipeView, factor: number): MenuRecipe {
  const scores: Partial<Record<MenuScoreDimension, { value: number; preliminary: boolean }>> = {};
  for (const dimension of MENU_SCORE_DIMENSIONS) {
    const state = scoreState(view.scores.find((score) => score.dimension === dimension));
    if (state.value !== undefined) {
      scores[dimension] = { value: state.value, preliminary: state.kind === "preliminary" };
    }
  }
  return {
    id: view.id,
    title: view.title,
    ingredients: view.allIngredients,
    allergens: view.allergens,
    diet: view.diet,
    ingredientsKnown: view.ingredientsKnown,
    dietCondition: view.dietCondition,
    categories: view.categories,
    mainIngredientIds: view.menuFacts?.mainIngredientIds,
    totalTimeMinutes: view.totalTimeMinutes,
    time: view.menuFacts?.time,
    scores,
    servings: view.servings,
    price: recipePrice(view, factor),
  };
}
