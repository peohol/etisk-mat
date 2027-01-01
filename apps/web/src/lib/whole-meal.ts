import {
  foodGroupOf,
  isFlavouring,
  isMainDish,
  mealAdditions,
  mealComponentsOf,
  primaryMealOf,
  withAdditions,
  type MealAddition,
  type MealComponents,
  type Recipe,
} from "@etisk-mat/domain";
import type { RecipeView } from "@/lib/recipe-data";

/** Delene av et helt måltid som retten gir én person, regnet av de samme tallene leseren ser. */
export function mealComponentsOfView({
  allIngredients,
  energyPerServingKcal,
  ingredientContributions,
  servings,
}: Pick<
  RecipeView,
  "allIngredients" | "energyPerServingKcal" | "ingredientContributions" | "servings"
>): MealComponents {
  const categories = new Map(allIngredients.map(({ id, category }) => [id, category]));
  return mealComponentsOf(
    ingredientContributions.map(({ ingredientId, eatenGrams, nutrients }) => {
      // Hvitløk uten mengde er for lite til å bety noe.
      const fallback = eatenGrams === undefined && isFlavouring(ingredientId) ? 0 : undefined;
      const perPerson = (amount = fallback) =>
        amount === undefined ? undefined : amount / servings;
      return {
        group: foodGroupOf({ id: ingredientId, category: categories.get(ingredientId) ?? "annet" }),
        grams: perPerson(eatenGrams),
        kcal: perPerson(nutrients.kcal),
        proteinGrams: perPerson(nutrients.g_protein),
      };
    }),
    energyPerServingKcal !== null,
  );
}

/** Det som er annerledes når tilbehøret er regnet med. */
const MEAL_FIELDS = [
  "allIngredients",
  "allergens",
  "comparablePriceNok",
  "diet",
  "dietCondition",
  "energyPerServingKcal",
  "ingredientsKnown",
  "pricePerServingNok",
  "priceRangeHighNok",
  "priceRangeLowNok",
  "scores",
] as const satisfies (keyof RecipeView)[];

/** Et helt måltid med retten, per person. Tallene er regnet av alle varene, aldri av to ferdige tall. */
export interface WholeMealView extends Pick<RecipeView, (typeof MEAL_FIELDS)[number]> {
  additions: MealAddition[];
}

/** Måltidet med akkurat dette tilbehøret. */
export function wholeMealView(
  recipe: Recipe,
  additions: MealAddition[],
  viewOf: (recipe: Recipe) => RecipeView,
): WholeMealView {
  const meal = viewOf(withAdditions(recipe, additions));
  const fields = Object.fromEntries(MEAL_FIELDS.map((field) => [field, meal[field]]));
  return { ...(fields as Pick<RecipeView, (typeof MEAL_FIELDS)[number]>), additions };
}

/**
 * Visningen av retten, og av måltidet med standardtilbehøret når retten har noe. Rettens egne tall endres ikke. Bare
 * hovedretter er et måltid: en dipp eller en dessert sammenlignes som den er.
 */
export function withStandardMeal(
  recipe: Recipe,
  viewOf: (recipe: Recipe) => RecipeView,
): RecipeView {
  const view = viewOf(recipe);
  const meal = isMainDish(recipe) ? primaryMealOf(recipe) : undefined;
  const additions = meal && mealAdditions(recipe.portions, meal);
  if (!additions || additions.length === 0) return view;
  return { ...view, wholeMeal: wholeMealView(recipe, additions, viewOf) };
}

/** Retten slik den sammenlignes med andre måltider: med tilbehøret når den har noe. */
export const asWholeMeal = (view: RecipeView): RecipeView =>
  view.wholeMeal ? { ...view, ...view.wholeMeal } : view;
