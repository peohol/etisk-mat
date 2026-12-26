/**
 * Ferske og gamle butikkpriser (#640). Kassalapp slutter å følge enkelte butikker, men beholder den siste
 * prisen. 26.12.2026 var alle prisene fra KIWI og Coop i et utvalg på 53 varer over ett år gamle, mens de
 * fulgte butikkene hadde pris fra de siste dagene. Få priser lå imellom, så 30 og 90 dager gir nesten
 * samme resultat.
 */
export const FRESH_PRICE_WINDOW_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Antall døgn fra `from` til `to` (ISO). */
export function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / DAY_MS;
}

/**
 * Skiller butikkene med pris innenfor grensen fra den nyeste, fra dem med eldre eller ukjent dato.
 * Målt mot den nyeste i stedet for i dag, så en vare der alle prisene er gamle, fortsatt får den nyeste
 * tilgjengelige prisen (som da merkes som gammel). Har ingen dato, regnes alle som like ferske.
 */
export function splitByFreshness<T>(
  offers: readonly T[],
  priceDate: (offer: T) => string | null | undefined,
): { fresh: T[]; outdated: T[] } {
  const dated = offers.map((offer) => ({ offer, time: Date.parse(priceDate(offer) ?? "") }));
  const times = dated.map(({ time }) => time).filter(Number.isFinite);
  if (times.length === 0) return { fresh: [...offers], outdated: [] };
  const oldestFresh = Math.max(...times) - FRESH_PRICE_WINDOW_DAYS * DAY_MS;
  // En ukjent dato (NaN) er aldri `>=` og regnes dermed som gammel.
  return {
    fresh: dated.filter(({ time }) => time >= oldestFresh).map(({ offer }) => offer),
    outdated: dated.filter(({ time }) => !(time >= oldestFresh)).map(({ offer }) => offer),
  };
}

/** Så gammel må prisen være før leseren får beskjed i oppskriften. */
const NOTICE_PRICE_AGE_DAYS = 365;

/** Om prisen er så gammel at en oppskrift ikke skal fremstå som ferskt priset. Ukjent dato gir `false`. */
export function isYearOldPrice(priceDate: string | null | undefined, now: Date): boolean {
  return priceDate ? daysBetween(priceDate, now.toISOString()) > NOTICE_PRICE_AGE_DAYS : false;
}
