import {
  kcalPerServing,
  nearestServings,
  ratioDistance,
  withServings,
  type EnergyBasis,
  type PortionRange,
  type Recipe,
} from "@etisk-mat/domain";
import type { CorrectionChange } from "@/lib/portion-assessment";

/* Det i utredningen (docs/plans/porsjonssystem/) som ikke ble en del av modellen. Brukes ikke av nettstedet. */

/** Retter dokumenterte feil i oppskriften. En rettet mengde står i gram, så den ikke avhenger av en stykkvekt. */
export function corrected(recipe: Recipe, changes: readonly CorrectionChange[]): Recipe {
  const removed = new Set(
    changes.flatMap((change) => (change.type === "remove" ? [change.line] : [])),
  );
  const lineFor = (index: number) => {
    const line = recipe.ingredients[index];
    if (line === undefined) throw new Error(`${recipe.id} har ingen linje ${index}.`);
    return line;
  };
  const ingredients = [...recipe.ingredients];
  let { servings } = recipe;
  for (const change of changes) {
    if (change.type === "servings") servings = change.value;
    if (change.type === "remove") lineFor(change.line);
    if (change.type === "ingredient")
      ingredients[change.line] = { ...lineFor(change.line), ingredientId: change.ingredientId };
    if (change.type === "grams") {
      const {
        countedUnit: _unit,
        unspecifiedQuantity: _unspecified,
        unspecifiedAccepted: _accepted,
        displayQuantityMin: _min,
        edibleWeight: _edible,
        measuredAs: _measured,
        ...line
      } = lineFor(change.line);
      ingredients[change.line] = {
        ...line,
        ingredientId: ingredients[change.line]!.ingredientId,
        ...inGrams(change.value),
      };
    }
    if (change.type === "add")
      ingredients.push({
        ingredientId: change.ingredientId,
        optional: false,
        ...inGrams(change.grams),
      });
  }
  const kept = ingredients.filter((_, index) => !removed.has(index));
  return withServings({ ...recipe, ingredients: kept }, servings);
}

const inGrams = (grams: number) =>
  ({
    displayQuantity: grams,
    displayUnit: "g",
    canonicalQuantity: grams,
    canonicalUnit: "g",
  }) as const;

/** Modell C: antallet som gir energien nærmest referansen for måltidet, uten å se på noe annet. */
export const energyNormalizedServings = (
  energy: EnergyBasis,
  { reference }: PortionRange,
): number => nearestServings((count) => ratioDistance(kcalPerServing(energy, count), reference))!;
