import type { ClarificationGrant } from "./agentClarification";
import type { Ingredient } from "./ingredient";
import { statesMass, statesMassOrVolume } from "./quantityCrossCheck";
import type { RecipeIngredient } from "./recipe";
import {
  countedSeasoningForm,
  type CountedSeasoningForm,
  isWholeSpiceRemovedBeforeServing,
  type SeasoningLine,
} from "./wholeSpice";

/**
 * Telte linjer som kan stå uten vekt når en avgjort regel gir lov (ADR 0190 pkt. 8, ADR 0184 pkt. 19–20). De vises
 * med antallet, regnes ikke med i skårene, og leseren får vite det. Hvilke linjer det gjelder, står bare her.
 */
export type UncountedLineKind = "whole_spice" | "herb_leaves" | "herb_sprigs" | "spice_threads";

/** Tillatelsen en avgjort regel må gi før en slik linje er publiseringsklar. */
export const UNCOUNTED_LINE_GRANTS = {
  whole_spice: "counted_spice_without_weight",
  herb_leaves: "herb_leaves_without_weight",
  herb_sprigs: "counted_spice_without_weight",
  spice_threads: "counted_spice_without_weight",
} as const satisfies Record<UncountedLineKind, ClarificationGrant>;

/**
 * Hvorfor linjen ikke er med i skårene, sagt til leseren etter «Vurderingene er uten …». Hele krydder som tas ut
 * før servering, spises ikke, og trenger ingen forklaring.
 */
export const UNCOUNTED_LINE_REASONS: Partial<Record<UncountedLineKind, string>> = {
  herb_leaves: "fordi mengden er oppgitt i blader",
  herb_sprigs: "fordi mengden er oppgitt i kvister",
  spice_threads: "fordi mengden er oppgitt i tråder",
};

/**
 * Timiankvister og safrantråder (#1140): repo-eier avgjorde 2.1.2027 at de følger regelen for hele krydder. Ingen
 * godkjent kilde har vekten av én. Andre urter i kvister (rosmarin, dill) er ikke avgjort, og trenger vekt.
 */
const COUNTED_SEASONINGS: readonly (CountedSeasoningForm & { kind: UncountedLineKind })[] = [
  { kind: "herb_sprigs", ingredient: /timian/, counted: /kvist/, source: /kvist|\bsprigs?\b/ },
  {
    kind: "spice_threads",
    ingredient: /safran/,
    counted: /trad/,
    source: /\b(?:safran)?trad(?:er)?\b|\bthreads?\b|\bstrands?\b/,
  },
];

/**
 * Urter oppgitt i blader («12 basilikumblader», #957). Bare krydder og urter: salat, spinat og kål er mat, og
 * trenger vekt. Bunt, kvist og stykk er mer enn noen blader og trenger det også. Oppgir kilden vekten eller
 * volumet, skal det brukes.
 */
function countsHerbLeaves(
  ingredient: Pick<Ingredient, "category">,
  {
    displayUnit,
    countedUnit,
    sourceLines = [],
  }: Pick<RecipeIngredient, "displayUnit" | "countedUnit" | "sourceLines">,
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
  line: SeasoningLine,
): UncountedLineKind | undefined {
  if (isWholeSpiceRemovedBeforeServing(ingredient, line)) return "whole_spice";
  if (countsHerbLeaves(ingredient, line)) return "herb_leaves";
  // «8 tråder eller 1 ts konditorfarge» er fortsatt tråder, så et volum på linjen er ikke krydderets mengde.
  if (line.sourceLines?.some(statesMass)) return undefined;
  return countedSeasoningForm(COUNTED_SEASONINGS, ingredient, line)?.kind;
}
