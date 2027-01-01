import {
  personalPortion,
  personalPortionOfUnknown,
  portionCaseOf,
  portionFacts,
  portionProblems,
  type Ingredient,
  type PersonalPortion,
  type PortionEnergy,
  type PortionNumbers,
  type PortionProblem,
  type Recipe,
} from "@etisk-mat/domain";
import { servedWithKcal } from "./mealSides";

/* Porsjonskontrollen i domenet, med energien i tilbehøret fra Matvaretabellen. */

type Ingredients = ReadonlyMap<string, Ingredient>;

/** Tallene kontrollen trenger. `ingredientsById` er ingrediensene oppskriften er regnet med. */
export const portionFactsOf = (
  recipe: Recipe,
  numbers: PortionNumbers,
  ingredientsById: Ingredients,
): PortionEnergy =>
  portionFacts(recipe, numbers, ingredientsById, servedWithKcal(recipe.portions?.servedWith));

/** Alt som gjenstår før standardporsjonen til oppskriften er avgjort. */
export const recipePortionProblems = (
  recipe: Recipe,
  numbers: PortionNumbers,
  ingredientsById: Ingredients,
): PortionProblem[] => portionProblems(recipe, portionFactsOf(recipe, numbers, ingredientsById));

/** Grunnlaget for et kcal-mål, eller `null` når for lite av energien er kjent. */
export function personalPortionOf(
  recipe: Recipe,
  numbers: PortionNumbers,
  ingredientsById: Ingredients,
): PersonalPortion | null {
  if (!numbers.energyPerServingKcal) return null;
  const portion = portionCaseOf(recipe, portionFactsOf(recipe, numbers, ingredientsById));
  return portion
    ? personalPortion(portion)
    : personalPortionOfUnknown(numbers.energyPerServingKcal);
}
