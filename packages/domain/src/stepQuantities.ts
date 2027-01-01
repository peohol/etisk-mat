import type { RecipeIngredient } from "./recipe";
import type { RecipeStep } from "./recipeStep";

/** «⅓» skrives som 0,33, så tre deler blir ikke nøyaktig hele mengden. */
const SUM_TOLERANCE = 0.03;

type Line = Pick<RecipeIngredient, "displayQuantity" | "displayUnit">;
type Step = Pick<RecipeStep, "id" | "ingredientRefs">;

/**
 * Mengder i stegene som ikke stemmer med ingredienslinjen, én setning per linje. Et steg kan oppgi hele mengden eller en
 * del av den, og delene skal til sammen bli hele: 3 av 6 tomater i ett steg og 3 i et annet. Ren funksjon.
 */
export function stepQuantityProblems(
  lines: readonly Line[],
  steps: readonly Step[],
  nameOf: (position: number) => string = (position) => `linje ${position}`,
): string[] {
  const parts = new Map<number, { stepId: string; quantity: number; unit: string }[]>();
  for (const { id, ingredientRefs } of steps)
    for (const { recipeIngredientPosition, displayQuantity, displayUnit } of ingredientRefs) {
      if (displayQuantity === undefined || displayUnit === undefined) continue;
      const line = lines[recipeIngredientPosition];
      if (line?.displayQuantity === displayQuantity && line.displayUnit === displayUnit) continue;
      const found = parts.get(recipeIngredientPosition) ?? [];
      found.push({ stepId: id, quantity: displayQuantity, unit: displayUnit });
      parts.set(recipeIngredientPosition, found);
    }
  return [...parts].flatMap(([position, found]) => {
    const { displayQuantity: whole, displayUnit } = lines[position] ?? {};
    const sum = found.reduce((total, { quantity }) => total + quantity, 0);
    const addsUp =
      whole !== undefined &&
      found.every(({ unit }) => unit === displayUnit) &&
      Math.abs(sum - whole) <= whole * SUM_TOLERANCE;
    if (addsUp) return [];
    const stated = found
      .map(({ stepId, quantity, unit }) => `${quantity} ${unit} i «${stepId}»`)
      .join(", ");
    const own = whole === undefined ? "ingen mengde" : `${whole} ${displayUnit}`;
    return [
      `${nameOf(position)}: stegene oppgir ${stated}, men ingredienslinjen har ${own}. Utelat mengden når steget bruker alt, eller oppgi delen i hvert steg, så delene blir hele mengden.`,
    ];
  });
}
