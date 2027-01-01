// Fra oppskriftene til linjer på handlelista. Rene funksjoner, felles for alle handlelistene.

import {
  purchaseNeed,
  type IngredientCategory,
  type PracticalLine,
  type QuantityMode,
} from "@etisk-mat/domain";
import { practicalLinesOf, shownQuantities, type QuantityRecipe } from "@/lib/practical-quantities";
import type { RecipeView } from "@/lib/recipe-data";
import { ingredientNameList, upperFirst } from "@/lib/text";
import type { ShoppingContribution, ShoppingIngredientMeta } from "./aggregate";

/**
 * Navn og kategori per ingrediens-id, fra linjene i de planlagte rettene (aldri en ingrediens uten navn). Navnet har
 * med egenskapene man må vite i butikken: «Kvernet kalvekjøtt». Trenger rettene ulike varianter, nevnes alle.
 */
export function ingredientMeta(
  views: readonly Pick<RecipeView, "ingredients">[],
): ReadonlyMap<string, ShoppingIngredientMeta> {
  const variants = new Map<string, { names: Set<string>; category: IngredientCategory }>();
  for (const line of views.flatMap((view) => view.ingredients)) {
    const known = variants.get(line.ingredientId);
    if (known) known.names.add(line.purchaseName);
    else
      variants.set(line.ingredientId, {
        names: new Set([line.purchaseName]),
        category: line.category,
      });
  }
  return new Map(
    [...variants].map(([id, { names, category }]) => [
      id,
      { name: upperFirst(ingredientNameList([...names])), category },
    ]),
  );
}

/** Linjen slik varen kjøpes: «5 dl kokt ris» er 110 g tørr ris (#932). */
const boughtLine = (
  line: RecipeView["ingredients"][number] | undefined,
  measured: PracticalLine,
) =>
  line?.dryGrams === undefined
    ? measured
    : {
        displayUnit: "g" as const,
        displayQuantity: line.dryGrams,
        rule: line.quantityRule,
      };

/**
 * Det retten trenger av hver vare når den lages i `scale` ganger oppskriftens mengde: mengdene leseren får se på
 * oppskriften, i butikkvekt. Alle handlelister regnes herfra.
 */
export function recipeContributions(
  recipe: QuantityRecipe,
  scale: number,
  mode: QuantityMode | undefined,
): ShoppingContribution[] {
  const lines = practicalLinesOf(recipe);
  const shown = shownQuantities(recipe, scale, mode);
  return recipe.ingredientContributions.map((contribution, index) => {
    const line = recipe.ingredients[index];
    const amount = shown.lines[index]?.scale ?? scale;
    const scaled = (value: number | undefined) =>
      value === undefined ? undefined : value * amount;
    return {
      ingredientId: contribution.ingredientId,
      grams: scaled(contribution.grams),
      ...(lines[index] ? { need: purchaseNeed(boughtLine(line, lines[index]), amount) } : {}),
      ...(line?.estimateBasis !== undefined
        ? { estimate: line.estimatedPortion ? ("portion" as const) : ("calculation" as const) }
        : {}),
      priceCentralNok: scaled(contribution.priceCentralNok),
      priceLowNok: scaled(contribution.priceLowNok),
      priceHighNok: scaled(contribution.priceHighNok),
      priceUncorrected: contribution.priceUncorrected,
      priceEstimatedFrom: contribution.priceEstimatedFrom,
    };
  });
}

/** Det samme for retten og tilbehøret, regnet hver for seg, så avrundingen av rettens mengder ikke påvirkes av det. */
export const mealContributions = (
  parts: readonly QuantityRecipe[],
  scale: number,
  mode: QuantityMode | undefined,
): ShoppingContribution[] => parts.flatMap((part) => recipeContributions(part, scale, mode));

/**
 * Bidragene for ingrediensene brukeren mangler. En ingrediens uten masse er med uten mengde og pris.
 */
export function shoppingContributions(
  recipe: QuantityRecipe,
  missingIngredientIds: readonly string[],
  mode: QuantityMode | undefined,
  scale = 1,
): ShoppingContribution[] {
  const all = recipeContributions(recipe, scale, mode);
  return missingIngredientIds.flatMap((ingredientId): ShoppingContribution[] => {
    const lines = all.filter((line) => line.ingredientId === ingredientId);
    return lines.length > 0 ? lines : [{ ingredientId }];
  });
}
