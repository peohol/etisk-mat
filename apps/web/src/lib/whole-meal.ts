import {
  foodGroupOf,
  isFlavouring,
  mealComponentsOf,
  type MealComponents,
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
  const perPerson = (amount: number | undefined) =>
    amount === undefined ? undefined : amount / servings;
  return mealComponentsOf(
    ingredientContributions.map(({ ingredientId, eatenGrams, nutrients }) => ({
      group: foodGroupOf({ id: ingredientId, category: categories.get(ingredientId) ?? "annet" }),
      grams: perPerson(eatenGrams ?? (isFlavouring(ingredientId) ? 0 : undefined)),
      kcal: perPerson(nutrients.kcal),
      proteinGrams: perPerson(nutrients.g_protein),
    })),
    energyPerServingKcal !== null,
  );
}
