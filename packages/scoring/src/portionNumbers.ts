import type { EvidenceItem, Ingredient, PortionNumbers, Recipe } from "@etisk-mat/domain";
import { energyBaseForScaling } from "./energyBase";
import { resolveIngredientMassGrams } from "./mass";
import { findNutrientValue, type RecipeNutrientsPerServing } from "./recipeNutrients";

/**
 * Tallene porsjonskontrollen trenger når oppskriften ikke har en ferdig visning (pipelinen). Samme energi som nettstedet
 * viser: hele kcal per porsjon, der en liten mangel i grunnlaget er regnet opp, også på linjene.
 */
export function portionNumbersOf(
  recipe: Pick<Recipe, "ingredients">,
  nutrients: RecipeNutrientsPerServing,
  ingredientsById: ReadonlyMap<string, Ingredient>,
  evidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>,
): PortionNumbers {
  const base = energyBaseForScaling(nutrients)?.baseKcalPerServing ?? null;
  const known = nutrients.energyPerServing.kcal?.amountPerServing;
  const factor = base !== null && known ? base / known : 1;
  return {
    energyPerServingKcal: base === null ? null : Math.round(base),
    ingredientContributions: recipe.ingredients.map((line) => {
      const id = line.ingredientId;
      const ingredient = ingredientsById.get(id);
      const eatenGrams = ingredient && resolveIngredientMassGrams(line, ingredient).grams;
      const per100g = findNutrientValue(evidenceByIngredientId.get(id) ?? [], id, "kcal");
      return eatenGrams === undefined || per100g === undefined
        ? { nutrients: {}, eatenGrams }
        : { nutrients: { kcal: (eatenGrams / 100) * per100g * factor }, eatenGrams };
    }),
  };
}
