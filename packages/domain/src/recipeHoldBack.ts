/**
 * Når en oppskrift holdes tilbake av ingrediensdata (ADR 0093/0098). Samme regel avgjør om pipelinen
 * holder den tilbake, om den slippes videre, og om agent-API-et ber om en ny kjøring for den. Kalleren
 * måler dekningen med sine egne kilder; her ligger bare regelen.
 */

/** Dekningen for én linje som teller i vurderingen (se `isSubstantialLine`). */
export interface LineReadiness {
  /** Kan mengden regnes om til gram? */
  massResolvable: boolean;
  /** Finnes næringstall (egne eller lånte)? */
  hasNutrition: boolean;
  /** Finnes miljøtall? */
  hasEnvironment: boolean;
  /** Er næringen avklart uten tall (vann, eller godkjent som «ikke aktuelt», ADR 0178)? */
  nutritionNotNeeded: boolean;
}

/** Teller linjen? Uspesifisert mengde («etter smak») og garnityr gjør ikke det. */
export function isSubstantialLine(line: {
  unspecifiedQuantity?: boolean | undefined;
  isGarnish?: boolean | undefined;
}): boolean {
  return line.unspecifiedQuantity !== true && line.isGarnish !== true;
}

/** Kan linjen alene gi minst én delskår? Krever masse og minst ett tall, aldri bare en avklaring. */
export function lineGivesScore(line: LineReadiness): boolean {
  return line.massResolvable && (line.hasNutrition || line.hasEnvironment);
}

/** Mangler linjen næring som verken finnes eller er avklart? */
export function lineLacksNutrition(line: LineReadiness): boolean {
  return !line.hasNutrition && !line.nutritionNotNeeded;
}

/** Skal oppskriften holdes tilbake? Ja når ingen linje gir skår, eller når en linje mangler næring. */
export function isRecipeHeldBack(lines: readonly LineReadiness[]): boolean {
  return !lines.some(lineGivesScore) || lines.some(lineLacksNutrition);
}
