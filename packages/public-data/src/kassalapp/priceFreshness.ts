import { FRESH_PRICE_WINDOW_DAYS } from "@etisk-mat/domain";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Skiller butikkene med pris innenfor grensen fra den nyeste, fra dem med eldre eller ukjent dato (#640).
 * Målt mot den nyeste i stedet for i dag, så en vare der alle prisene er gamle, fortsatt får den nyeste
 * tilgjengelige prisen (som da justeres, se `priceAge`). Har ingen dato, regnes alle som like ferske.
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
