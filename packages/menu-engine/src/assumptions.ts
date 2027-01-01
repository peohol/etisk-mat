/**
 * Tallene motoren selv legger til grunn. Alle er FORSLAG fra utviklingen, ikke vedtatt. Peder avgjør dem sammen med
 * standardvektene (leveranse 7), og motoren brukes ikke i appen før det. Vektene, og hvor god hver rett er, kommer fra kalleren.
 */

/** En rett vi ikke vet hvor god er, regnes som midt på skalaen, så det verken lønner eller straffer seg. */
export const UNKNOWN_VALUE = 0.5;

/** Trekket for to like middager etter hverandre. Halvert med to dager ekstra imellom, og videre nedover. */
export const similarityAfter = (daysBetween: number): number => 1 / (1 + daysBetween / 2);

/** Lysten på samme rett kommer saktere tilbake: omtrent en tredel av trekket er igjen etter to uker. */
export const repeatAfter = (days: number): number => Math.exp(-days / 14);
