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
  /** Kcal-målet gjelder hele måltidet, så prisen og energien skaleres med det samme tilbehøret. */
  personalPortion: RecipeView["personalPortion"];
}

/** Det kcal-målet deles på når retten spises med tilbehør: energien i hele måltidet. Null når den er ukjent. */
export const mealPortion = (
  dish: Pick<RecipeView, "personalPortion">,
  mealKcal: number | null,
): RecipeView["personalPortion"] =>
  dish.personalPortion && mealKcal
    ? { covers: "retten_og_tilbehoret", mealKcal, maxFactor: dish.personalPortion.maxFactor }
    : null;

/** Måltidet av visningen av retten alene, og den av retten med tilbehøret. */
export function wholeMealView(
  dish: Pick<RecipeView, "personalPortion">,
  meal: RecipeView,
  additions: MealAddition[],
): WholeMealView {
  const fields = Object.fromEntries(MEAL_FIELDS.map((field) => [field, meal[field]]));
  return {
    ...(fields as Pick<RecipeView, (typeof MEAL_FIELDS)[number]>),
    additions,
    personalPortion: mealPortion(dish, meal.energyPerServingKcal),
  };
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
  return {
    ...view,
    wholeMeal: wholeMealView(view, viewOf(withAdditions(recipe, additions)), additions),
  };
}

/** Retten slik den er med et bestemt tilbehør, eller alene når den ikke skal ha noe. */
export function withMeal(
  { wholeMeal: _standard, ...dish }: RecipeView,
  meal: { view: RecipeView; additions: MealAddition[] } | undefined,
): RecipeView {
  return meal
    ? asWholeMeal({ ...dish, wholeMeal: wholeMealView(dish, meal.view, meal.additions) })
    : dish;
}

/** Retten slik den sammenlignes med andre måltider: med tilbehøret når den har noe. */
export const asWholeMeal = (view: RecipeView): RecipeView =>
  view.wholeMeal ? { ...view, ...view.wholeMeal } : view;
