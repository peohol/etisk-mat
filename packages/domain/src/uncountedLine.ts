import type { ClarificationGrant } from "./agentClarification";
import type { Ingredient } from "./ingredient";
import { statesMassOrVolume } from "./quantityCrossCheck";
import type { RecipeIngredient } from "./recipe";
import { isWholeSpiceRemovedBeforeServing } from "./wholeSpice";

/**
 * Telte linjer som kan stå uten vekt når en avgjort regel gir lov (ADR 0190 pkt. 8, ADR 0184 pkt. 19). De vises
 * med antallet, regnes ikke med i skårene, og leseren får vite det. Hvilke linjer det gjelder, står bare her.
 */
export type UncountedLineKind = "whole_spice" | "herb_leaves";

/** Tillatelsen en avgjort regel må gi før en slik linje er publiseringsklar. */
export const UNCOUNTED_LINE_GRANTS = {
  whole_spice: "counted_spice_without_weight",
  herb_leaves: "herb_leaves_without_weight",
} as const satisfies Record<UncountedLineKind, ClarificationGrant>;

type CountedLine = Parameters<typeof isWholeSpiceRemovedBeforeServing>[1] &
  Pick<RecipeIngredient, "countedUnit" | "sourceLines">;

/**
 * Urter oppgitt i blader («12 basilikumblader», #957). Bare krydder og urter: salat, spinat og kål er mat, og
 * trenger vekt. Bunt, kvist og stykk er mer enn noen blader og trenger det også. Oppgir kilden vekten eller
 * volumet, skal det brukes.
 */
function countsHerbLeaves(
  ingredient: Pick<Ingredient, "category">,
  { displayUnit, countedUnit, sourceLines = [] }: CountedLine,
): boolean {
  return (
    ingredient.category === "krydder_urter" &&
    displayUnit === "stk" &&
    /^blad(?:er)?$/iu.test(countedUnit?.trim() ?? "") &&
    !sourceLines.some(statesMassOrVolume)
  );
}

/** Hva slags telt linje uten vekt dette er, eller `undefined` når linjen må ha vekt. Ren funksjon. */
export function uncountedLineKind(
  ingredient: Pick<Ingredient, "canonicalName" | "category"> & Partial<Pick<Ingredient, "slug">>,
  line: CountedLine,
): UncountedLineKind | undefined {
  if (isWholeSpiceRemovedBeforeServing(ingredient, line)) return "whole_spice";
  return countsHerbLeaves(ingredient, line) ? "herb_leaves" : undefined;
}
