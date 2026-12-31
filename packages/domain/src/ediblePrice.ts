import { z } from "zod";
import type { PriceObservation } from "./priceSnapshot";

/**
 * Pris per spiselig kilo (issue #645). Mengdene i oppskriftene er spiselig vekt, mens butikkprisen for en
 * hel vare også gjelder skall, stein, skrell og bein. Derfor deles kiloprisen for en hel vare på
 * matvarens spiselige andel fra Matvaretabellen. Regelen står bare her og brukes av prisberegningen,
 * nettsiden og agentenes prisoppslag. Oppgir oppskriften vekten med bein eller skall, regnes den om til
 * spiselig vekt først (`lineEdibleWeight`). Spises varen med skallet, er andelen 1 (`lineEdibleFraction`).
 */

/**
 * Hva pakningens vekt gjelder: `whole` = hel vare, der noe ikke spises (skall, stein, skrell, bein);
 * `edible` = alt i pakningen kan spises (renset vare, eller en vare uten avfall).
 */
export const PriceItemForm = z.enum(["whole", "edible"]);
export type PriceItemForm = z.infer<typeof PriceItemForm>;

/** Hvorfor en kilopris ikke kunne rettes for det som ikke spises. Prisen brukes da som den er. */
export type EdiblePriceGap =
  /** Vi vet ikke om butikkvaren er hel eller renset. */
  | "missing_item_form"
  /** Varen er hel, men Matvaretabellen har ingen spiselig andel for matvaren. */
  | "missing_edible_fraction";

export interface EdiblePriceFactor {
  /** Det kiloprisen ganges med: 1 ÷ spiselig andel for en hel vare, ellers 1. */
  factor: number;
  gap?: EdiblePriceGap;
}

/**
 * Faktoren som gjør en butikkpris per kilo om til pris per spiselig kilo. En pris regnet per stykk
 * (`basis: piece`) er alt per spiselig kilo, fordi stykkvekten i Matvaretabellen er uten skall.
 */
export function ediblePriceFactor(input: {
  basis: PriceObservation["basis"];
  itemForm: PriceItemForm | undefined;
  /** Spiselig andel av hel vare, i (0, 1]. */
  edibleFraction: number | undefined;
}): EdiblePriceFactor {
  const { basis, itemForm, edibleFraction } = input;
  if (basis === "piece" || itemForm === "edible" || edibleFraction === 1) return { factor: 1 };
  if (itemForm === undefined) return { factor: 1, gap: "missing_item_form" };
  if (edibleFraction === undefined) return { factor: 1, gap: "missing_edible_fraction" };
  return { factor: 1 / edibleFraction };
}

/** Kilopris per spiselig kilo: hovedtall og typisk spenn. */
export interface EdiblePrice {
  nokPerKg: number;
  nokPerKgLow?: number;
  nokPerKgHigh?: number;
  /** Satt når minst én av prisene ikke kunne rettes. */
  gap?: EdiblePriceGap;
}

export type EdiblePriceInput = Pick<
  PriceObservation,
  | "nokPerKg"
  | "nokPerKgLow"
  | "nokPerKgHigh"
  | "basis"
  | "itemForm"
  | "lowItemForm"
  | "highItemForm"
>;

/**
 * Gjør en prisobservasjon om til pris per spiselig kilo. Nedre og øvre pris rettes ut fra hver sin vare.
 * Spennet omslutter alltid hovedtallet, også når varene er av ulik type.
 */
export function ediblePrice(
  observation: EdiblePriceInput,
  edibleFraction: number | undefined,
): EdiblePrice {
  const { basis, nokPerKgLow, nokPerKgHigh } = observation;
  const main = ediblePriceFactor({ basis, itemForm: observation.itemForm, edibleFraction });
  const nokPerKg = observation.nokPerKg * main.factor;
  if (nokPerKgLow === undefined || nokPerKgHigh === undefined) {
    return { nokPerKg, ...(main.gap ? { gap: main.gap } : {}) };
  }
  // Et merke på en vare i spennet gjelder den varen (stykkpriser lagres som `edible`). Uten merke er
  // hovedvarens grunnlag det beste vi vet: et spenn av stykkpriser skal ikke rettes.
  const end = (itemForm: PriceItemForm | undefined) =>
    ediblePriceFactor({ basis: itemForm ? "weight" : basis, itemForm, edibleFraction });
  const low = end(observation.lowItemForm);
  const high = end(observation.highItemForm);
  const ends = [nokPerKg, nokPerKgLow * low.factor, nokPerKgHigh * high.factor];
  const gap = main.gap ?? low.gap ?? high.gap;
  return {
    nokPerKg,
    nokPerKgLow: Math.min(...ends),
    nokPerKgHigh: Math.max(...ends),
    ...(gap ? { gap } : {}),
  };
}

/** Merket en vare i spennet lagres med. En stykkpris er alt per spiselig kilo. */
export function bandItemForm(
  item: Pick<PriceObservation, "basis" | "itemForm">,
): PriceItemForm | undefined {
  return item.basis === "piece" ? "edible" : item.itemForm;
}
