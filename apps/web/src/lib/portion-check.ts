import {
  personalPortion,
  personalPortionOfUnknown,
  portionCaseOf,
  portionProblems,
  type CookedForm,
  type EnergyBasis,
  type Ingredient,
  type PersonalPortion,
  type PortionEnergy,
  type PortionProblem,
  type Recipe,
} from "@etisk-mat/domain";
import { servedWithKcal } from "@etisk-mat/matvaretabellen";
import type { RecipeView } from "@/lib/recipe-data";

/* Kobler porsjonskontrollen (`portionProblems` i domenet) til appens egne tall for oppskriften. */

type ViewNumbers = Pick<RecipeView, "energyPerServingKcal" | "ingredientContributions">;

/** Hvor mye av energien som følger hver person, og hvor mye som deles på dem. `null` når under 90 % er kjent. */
export function energyBasis(
  { ingredients, servings }: Pick<Recipe, "ingredients" | "servings">,
  { energyPerServingKcal, ingredientContributions }: ViewNumbers,
): EnergyBasis | null {
  if (energyPerServingKcal === null) return null;
  const perPersonKcal = ingredients.reduce(
    (sum, { gramPerServing }, index) =>
      gramPerServing === undefined
        ? sum
        : sum + (ingredientContributions[index]?.nutrients.kcal ?? 0) / servings,
    0,
  );
  return { perPersonKcal, sharedKcal: (energyPerServingKcal - perPersonKcal) * servings };
}

export type CookedFormOf = (ingredientId: string) => CookedForm | undefined;

/** Ferdig vekt av tilbehøret hver person får. Tørr ris og pasta regnes om til kokt med Matvaretabellens forhold. */
export const cookedPerPersonGrams = (
  { ingredients }: Pick<Recipe, "ingredients">,
  cookedFormOf: CookedFormOf,
): number =>
  ingredients.reduce(
    (sum, { ingredientId, gramPerServing = 0 }) =>
      sum + gramPerServing / (cookedFormOf(ingredientId)?.dryFraction ?? 1),
    0,
  );

/** Tallene kontrollen trenger. `ingredientsById` er ingrediensene oppskriften er regnet med. */
export const portionFactsOf = (
  recipe: Recipe,
  view: ViewNumbers,
  ingredientsById: ReadonlyMap<string, Ingredient>,
): PortionEnergy => ({
  energy: energyBasis(recipe, view),
  cookedPerPersonGrams: cookedPerPersonGrams(recipe, (id) => ingredientsById.get(id)?.cookedForm),
  sidesKcal: servedWithKcal(recipe.portions?.servedWith),
  lines: recipe.ingredients.flatMap((line, index) => {
    const ingredient = ingredientsById.get(line.ingredientId);
    const grams = view.ingredientContributions[index]?.eatenGrams;
    return ingredient ? [{ line, ingredient, grams }] : [];
  }),
});

/** Alt som gjenstår før standardporsjonen til oppskriften er avgjort. */
export const recipePortionProblems = (
  recipe: Recipe,
  view: ViewNumbers,
  ingredientsById: ReadonlyMap<string, Ingredient>,
): PortionProblem[] => portionProblems(recipe, portionFactsOf(recipe, view, ingredientsById));

/** Grunnlaget for et kcal-mål, eller `null` når for lite av energien er kjent. */
export function personalPortionOf(
  recipe: Recipe,
  view: ViewNumbers,
  ingredientsById: ReadonlyMap<string, Ingredient>,
): PersonalPortion | null {
  if (!view.energyPerServingKcal) return null;
  const portion = portionCaseOf(recipe, portionFactsOf(recipe, view, ingredientsById));
  return portion ? personalPortion(portion) : personalPortionOfUnknown(view.energyPerServingKcal);
}
