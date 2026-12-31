// Fra oppskriftene til linjer på handlelista. Rene funksjoner, felles for alle handlelistene.

import type { IngredientCategory } from "@etisk-mat/domain";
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

/** Rettens linjer til handlelista, med masse og pris for hele oppskriften. */
export const viewContributions = (
  view: Pick<RecipeView, "ingredientContributions" | "ingredients">,
): ShoppingContribution[] =>
  view.ingredientContributions.map((contribution, index) => {
    const line = view.ingredients[index];
    return {
      ingredientId: contribution.ingredientId,
      grams: contribution.grams,
      ...(line?.estimateBasis !== undefined
        ? { estimate: line.estimatedPortion ? ("portion" as const) : ("calculation" as const) }
        : {}),
      priceCentralNok: contribution.priceCentralNok,
      priceLowNok: contribution.priceLowNok,
      priceHighNok: contribution.priceHighNok,
      priceUncorrected: contribution.priceUncorrected,
      priceEstimatedFrom: contribution.priceEstimatedFrom,
    };
  });

/**
 * Bidragene for ingrediensene brukeren mangler. En ingrediens uten masse er med uten mengde og pris.
 */
export function shoppingContributions(
  view: Pick<RecipeView, "ingredientContributions" | "ingredients">,
  missingIngredientIds: readonly string[],
): ShoppingContribution[] {
  const all = viewContributions(view);
  return missingIngredientIds.flatMap((ingredientId): ShoppingContribution[] => {
    const lines = all.filter((line) => line.ingredientId === ingredientId);
    return lines.length > 0 ? lines : [{ ingredientId }];
  });
}
