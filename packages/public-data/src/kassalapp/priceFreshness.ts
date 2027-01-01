import { FRESH_PRICE_WINDOW_DAYS } from "@etisk-mat/domain";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Skiller butikkene med fersk pris fra dem med eldre eller ukjent dato (#640). Er den nyeste prisen fersk ved
 * `now`, er grensen 90 døgn før `now`, så en pris som må justeres, aldri slår en fersk (ADR 20261226-8ene
 * pkt. 1). Ellers er den 90 døgn før den nyeste, så en vare der alle prisene er gamle, fortsatt får de nyeste
 * (som da justeres, se `priceAge`). Uten `now` måles det alltid mot den nyeste; det er nok når pakninger
 * sammenlignes. Har ingen dato, regnes alle som like ferske.
 */
export function splitByFreshness<T>(
  offers: readonly T[],
  priceDate: (offer: T) => string | null | undefined,
  now?: string,
): { fresh: T[]; outdated: T[] } {
  const windowMs = FRESH_PRICE_WINDOW_DAYS * DAY_MS;
  const dated = offers.map((offer) => ({ offer, time: Date.parse(priceDate(offer) ?? "") }));
  const times = dated.map(({ time }) => time).filter(Number.isFinite);
  if (times.length === 0) return { fresh: [...offers], outdated: [] };
  const newest = Math.max(...times);
  const freshToday = now === undefined ? NaN : Date.parse(now) - windowMs;
  const oldestFresh = Math.max(newest - windowMs, newest >= freshToday ? freshToday : -Infinity);
  // En ukjent dato (NaN) er aldri `>=` og regnes dermed som gammel.
  return {
    fresh: dated.filter(({ time }) => time >= oldestFresh).map(({ offer }) => offer),
    outdated: dated.filter(({ time }) => !(time >= oldestFresh)).map(({ offer }) => offer),
  };
}
