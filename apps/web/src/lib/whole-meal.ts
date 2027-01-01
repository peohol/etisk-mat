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
