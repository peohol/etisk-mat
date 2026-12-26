/**
 * Visning av antall porsjoner. Oppgir ikke kilden antallet, er det et anslag, og det skal leseren alltid se
 * (#674). Rene funksjoner.
 */

export function portionWord(servings: number): string {
  return servings === 1 ? "porsjon" : "porsjoner";
}

/** «4 porsjoner», eller «ca. 4 porsjoner (anslått)» når kilden ikke oppgir antallet. */
export function servingsLabel(servings: number, estimated: boolean): string {
  const count = `${servings} ${portionWord(servings)}`;
  return estimated ? `ca. ${count} (anslått)` : count;
}

/** Forbeholdet ved tall per porsjon når antallet er et anslag. */
export function estimatedServingsNote(servings: number): string {
  return `Kilden oppgir ikke hvor mange porsjoner oppskriften gir. Tallene per porsjon er derfor omtrentlige og bygger på vårt anslag: ${servings} ${portionWord(servings)}.`;
}
