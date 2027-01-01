/**
 * Tallene motoren selv legger til grunn. Alle er FORSLAG fra utviklingen, ikke vedtatt. Peder avgjør dem sammen med
 * standardvektene (leveranse 7), og motoren brukes ikke i appen før det. Vektene mellom hensynene står ikke i koden i det hele
 * tatt: kalleren må oppgi dem.
 */

/** Forskjeller i skår (poeng) og pris (kroner) som er mindre enn usikkerheten, skal ikke avgjøre noe. */
export const SCORE_STEP = 5;
export const NOK_STEP = 5;

/** Prisskalaen går fra 0 kroner (best) til dette beløpet per porsjon (dårligst). */
export const NOK_SCALE = 100;

/** Et ukjent hensyn regnes som midt på skalaen, så det verken lønner eller straffer seg. */
export const UNKNOWN_MERIT = 0.5;

/** En foreløpig skår bygger på lite data, og regnes som ukjent. */
export const knownScore = (score: { value: number; preliminary: boolean }): number | undefined =>
  score.preliminary ? undefined : score.value;

/** Mangler prisen på en vare, koster retten minst det vi vet. Den kan være dyr, men aldri billigere enn ukjent. */
export const priceMerit = (known: number, complete: boolean): number =>
  complete ? known : Math.min(known, UNKNOWN_MERIT);

/** Trekket for to like middager etter hverandre. Halvert med to dager ekstra imellom, og videre nedover. */
export const similarityAfter = (daysBetween: number): number => 1 / (1 + daysBetween / 2);

/** Lysten på samme rett kommer saktere tilbake: omtrent en tredel av trekket er igjen etter to uker. */
export const repeatAfter = (days: number): number => Math.exp(-days / 14);
