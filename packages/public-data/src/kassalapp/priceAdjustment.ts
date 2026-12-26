import { priceAge, type IngredientCategory, type PriceObservation } from "@etisk-mat/domain";
import { ssbGroupFor } from "../ssb/ingredientGroups";
import { priceIndexChange, type PriceIndexChange } from "../ssb/priceIndex";

/**
 * Hva alderen på en butikkpris gjør med prisen vi regner med (`priceAge` i domenet): en gammel pris justeres
 * med SSBs prisindeks for nærmeste varegruppe, og en pris over tre år brukes ikke. Prisraden i databasen er
 * uendret; justeringen gjøres når prisen leses, så den alltid følger den nyeste indeksen.
 */

/** En gammel butikkpris justert til siste måned SSB har tall for. Vises som «anslått». */
export interface AdjustedPrice extends PriceIndexChange {
  kind: "adjusted";
  /** Butikkprisen (kr/kg) før justeringen. */
  storeNokPerKg: number;
  /** Når butikkprisen gjaldt (ISO). */
  priceDate: string;
}

/** Hvorfor prisen vi regner med ikke er en fersk butikkpris. */
export type PriceAdjustment =
  | AdjustedPrice
  /** Prisen brukes som den er, men kan være utdatert: datoen er ukjent, eller indeksen dekker den ikke. */
  | { kind: "unadjusted"; reason: "unknown_date" | "no_index" }
  /** Over tre år gammel: varen mangler pris. */
  | { kind: "expired" };

export interface AgedPrice {
  /** Prisen det skal regnes med, eller null når den er for gammel. */
  observation: PriceObservation | null;
  /** Utelatt når butikkprisen er fersk. */
  adjustment?: PriceAdjustment;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

/**
 * Justerer hovedprisen og «typisk spenn» med samme faktor. En ende som er hovedvaren selv, følger den. For de
 * andre varene er prisdatoen ikke lagret, og de kan være ferskere: der gjelder det av butikkprisen og den
 * justerte prisen som gir videst spenn.
 */
function applyFactor(observation: PriceObservation, factor: number): PriceObservation {
  const { nokPerKg, nokPerKgLow, nokPerKgHigh } = observation;
  const end = (price: number, widest: (a: number, b: number) => number) =>
    round2(price === nokPerKg ? price * factor : widest(price, price * factor));
  return {
    ...observation,
    nokPerKg: round2(nokPerKg * factor),
    ...(nokPerKgLow !== undefined ? { nokPerKgLow: end(nokPerKgLow, Math.min) } : {}),
    ...(nokPerKgHigh !== undefined ? { nokPerKgHigh: end(nokPerKgHigh, Math.max) } : {}),
  };
}

/** Prisen det skal regnes med i dag, og hvorfor den eventuelt avviker fra butikkprisen. */
export function applyPriceAge(
  observation: PriceObservation,
  now: Date,
  category?: IngredientCategory,
): AgedPrice {
  switch (priceAge(observation, now)) {
    case "fresh":
      return { observation };
    case "expired":
      return { observation: null, adjustment: { kind: "expired" } };
    case "unknown_date":
      return { observation, adjustment: { kind: "unadjusted", reason: "unknown_date" } };
    case "old": {
      const priceDate = observation.sourcePriceDate!;
      const group = ssbGroupFor(observation.ingredientId, category);
      const change = priceIndexChange(group, priceDate, now);
      if (!change) return { observation, adjustment: { kind: "unadjusted", reason: "no_index" } };
      return {
        observation: applyFactor(observation, change.factor),
        adjustment: {
          kind: "adjusted",
          storeNokPerKg: observation.nokPerKg,
          priceDate,
          ...change,
        },
      };
    }
  }
}
