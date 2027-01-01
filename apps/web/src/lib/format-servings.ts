import {
  MEAL_SIDES,
  mealPartOf,
  type Recipe,
  type ServingsRange,
  type SourceServings,
  standardSides,
} from "@etisk-mat/domain";
import { wordList } from "@/lib/text";

/**
 * Visning av antall porsjoner. Oppgir ikke kilden ett bestemt antall, skal leseren alltid se det: enten er
 * antallet et anslag, eller så oppgir kilden et intervall (#674). Rene funksjoner.
 */
export interface ServingsInfo {
  /** Antallet tallene per porsjon er regnet med. */
  servings: number;
  /** Kilden oppgir ikke antallet. */
  servingsEstimated: boolean;
  /** Kildens intervall («6–8»). */
  servingsRange?: ServingsRange;
  /** Det kilden oppgir, når appen regner med noe annet («2 porsjoner»). */
  servingsInSource?: string;
  /** Det hovedretten vanligvis spises med («ris»), når den ikke er et helt måltid alene. */
  servedWith?: string;
}

const span = (min: number | undefined, max: number): string =>
  min === undefined || min === max ? String(max) : `${min}–${max}`;

/** Kildens antall når det ikke er det appen regner med, og enhetene («12–14 pannekaker»), som aldri er porsjoner. */
function differingSource(
  { servings: stated, range, units }: SourceServings,
  { servings, servingsRange }: Pick<Recipe, "servings" | "servingsRange">,
): string | undefined {
  // Intervallet står alt i «Omtrentlige tall», og to linjer om kilden kan si hver sin ting.
  if (servingsRange) return undefined;
  const unitText = units && `${span(units.countMin, units.count)} ${units.label}`;
  const [min, max] = range ? [range.min, range.max] : [stated, stated];
  if (max === undefined) return unitText;
  if (max === servings) return undefined;
  const portions = `${span(min, max)} ${portionWord(max)}`;
  return unitText ? `${portions} (${unitText})` : portions;
}

export function servingsInfo(
  recipe: Pick<
    Recipe,
    "servings" | "servingsNotInSource" | "servingsRange" | "portions" | "categories"
  >,
): ServingsInfo {
  const { source, servedWith } = recipe.portions ?? {};
  const inSource = source && differingSource(source, recipe);
  return {
    servings: recipe.servings,
    servingsEstimated: recipe.servingsNotInSource === true,
    ...(recipe.servingsRange ? { servingsRange: recipe.servingsRange } : {}),
    ...(inSource ? { servingsInSource: inSource } : {}),
    ...(servedWith && mealPartOf(recipe) === "trenger_tilbehor"
      ? {
          servedWith: wordList(standardSides(servedWith).map(({ side }) => MEAL_SIDES[side].label)),
        }
      : {}),
  };
}

export function portionWord(servings: number): string {
  return servings === 1 ? "porsjon" : "porsjoner";
}

/** «4 porsjoner» */
export const portionCount = (servings: number): string => `${servings} ${portionWord(servings)}`;

/** «4 porsjoner», «6–8 porsjoner», eller «ca. 4 porsjoner (anslått)» når kilden ikke oppgir antallet. */
export function servingsLabel({
  servings,
  servingsEstimated,
  servingsRange,
}: ServingsInfo): string {
  if (servingsRange) return `${servingsRange.min}–${servingsRange.max} porsjoner`;
  const count = portionCount(servings);
  return servingsEstimated ? `ca. ${count} (anslått)` : count;
}

/** Forbeholdet ved tall per porsjon når kilden ikke oppgir ett bestemt antall, ellers `null`. */
export function servingsNote({
  servings,
  servingsEstimated,
  servingsRange,
}: ServingsInfo): string | null {
  if (servingsRange) {
    return `Omtrentlige tall: Kilden oppgir ${servingsRange.min}–${servingsRange.max} porsjoner, og vi har regnet med ${servings}.`;
  }
  return servingsEstimated
    ? `Omtrentlige tall: Kilden oppgir ikke antall porsjoner, så vi har anslått ${servings}.`
    : null;
}

/** «Kilden oppgir 2 porsjoner. Passer med ris.», eller `null` når det ikke er noe å si. */
export function servingsContext({
  servingsInSource,
  servedWith,
}: Pick<ServingsInfo, "servingsInSource" | "servedWith">): string | null {
  const sentences = [
    ...(servingsInSource ? [`Kilden oppgir ${servingsInSource}.`] : []),
    ...(servedWith ? [`Passer med ${servedWith}.`] : []),
  ];
  return sentences.length > 0 ? sentences.join(" ") : null;
}
