import type { Recipe, ServingsRange } from "@etisk-mat/domain";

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
}

export function servingsInfo(
  recipe: Pick<Recipe, "servings" | "servingsNotInSource" | "servingsRange">,
): ServingsInfo {
  return {
    servings: recipe.servings,
    servingsEstimated: recipe.servingsNotInSource === true,
    ...(recipe.servingsRange ? { servingsRange: recipe.servingsRange } : {}),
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
