import type { PriceObservation } from "./priceSnapshot";

/**
 * Alderen på en butikkpris og hva den betyr for bruken. Regelen er Peders valg (#640 og ADR for
 * prisjustering med SSB-indeksen): ferske priser brukes som de er, gamle priser justeres for prisstigning,
 * og priser over tre år brukes ikke.
 */

/**
 * Så mange døgn er en butikkpris fersk. Kassalapp slutter å følge enkelte butikker, men beholder den siste
 * prisen. 26.12.2026 var alle prisene fra KIWI og Coop i et utvalg på 53 varer over ett år gamle, mens de
 * fulgte butikkene hadde pris fra de siste dagene. Få priser lå imellom, så 30 og 90 dager gir nesten
 * samme resultat.
 */
export const FRESH_PRICE_WINDOW_DAYS = 90;

/** Eldre priser enn dette brukes ikke; varen mangler da pris. */
export const MAX_PRICE_AGE_YEARS = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Antall døgn fra `from` til `to` (ISO). */
export function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / DAY_MS;
}

export type PriceAge =
  | "fresh"
  /** Over 90 døgn: justeres for prisstigning. */
  | "old"
  /** Over tre år: brukes ikke. */
  | "expired"
  /** Kilden oppga ikke når prisen gjaldt, så den kan ikke justeres. */
  | "unknown_date";

/**
 * Alderen på en pris. Uten prisdato vet vi bare at prisen er minst like gammel som da vi hentet den, så en
 * pris hentet for over tre år siden er for gammel uansett.
 */
export function priceAge(
  price: Pick<PriceObservation, "sourcePriceDate" | "retrievedAt">,
  now: Date,
): PriceAge {
  const date = price.sourcePriceDate ?? "";
  const known = Number.isFinite(Date.parse(date));
  const seen = known ? date : price.retrievedAt;
  const oldest = new Date(now);
  oldest.setUTCFullYear(oldest.getUTCFullYear() - MAX_PRICE_AGE_YEARS);
  if (Date.parse(seen) < oldest.getTime()) return "expired";
  if (!known) return "unknown_date";
  return daysBetween(seen, now.toISOString()) > FRESH_PRICE_WINDOW_DAYS ? "old" : "fresh";
}
