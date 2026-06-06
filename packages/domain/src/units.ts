import { z } from "zod";

/** Kanoniske enheter for intern beregning. Primært gram og milliliter. */
export const CanonicalUnit = z.enum(["g", "ml"]);
export type CanonicalUnit = z.infer<typeof CanonicalUnit>;

/** Tillatte visningsenheter for oppskrifter: gram, milliliter, teskje, spiseskje. */
export const DisplayUnit = z.enum(["g", "ml", "ts", "ss"]);
export type DisplayUnit = z.infer<typeof DisplayUnit>;

/** Norsk konvensjon: 1 ts = 5 ml, 1 ss = 15 ml. */
export const ML_PER_TS = 5;
export const ML_PER_SS = 15;

export interface CanonicalQuantity {
  quantity: number;
  unit: CanonicalUnit;
}

/**
 * Konverterer en visningsmengde til kanonisk mengde.
 *
 *  - g  -> g  (masse beholdes)
 *  - ml -> ml (volum beholdes)
 *  - ts -> ml (× 5)
 *  - ss -> ml (× 15)
 *
 * Merk: volum -> masse (ml -> g) krever tetthet (densityGramPerMl) og gjøres
 * bevisst IKKE her i v1. Se TODO.md for tetthetsbasert konvertering.
 */
export function displayToCanonical(quantity: number, unit: DisplayUnit): CanonicalQuantity {
  switch (unit) {
    case "g":
      return { quantity, unit: "g" };
    case "ml":
      return { quantity, unit: "ml" };
    case "ts":
      return { quantity: quantity * ML_PER_TS, unit: "ml" };
    case "ss":
      return { quantity: quantity * ML_PER_SS, unit: "ml" };
  }
}
