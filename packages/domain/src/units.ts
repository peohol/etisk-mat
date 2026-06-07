import { z } from "zod";

/** Kanoniske enheter for intern beregning. Primært gram og milliliter. */
export const CanonicalUnit = z.enum(["g", "ml"]);
export type CanonicalUnit = z.infer<typeof CanonicalUnit>;

/**
 * Tillatte visningsenheter for oppskrifter: gram, milliliter, teskje,
 * spiseskje og stykk.
 *
 * `stk` har ingen universell omregning til kanonisk enhet – den krever
 * ingrediensspesifikk standardvekt (`gramPerPiece`) eller en eksplisitt
 * oppgitt `canonicalQuantity`. Se docs/adr/0006.
 */
export const DisplayUnit = z.enum(["g", "ml", "ts", "ss", "stk"]);
export type DisplayUnit = z.infer<typeof DisplayUnit>;

/** Visningsenheter med deterministisk omregning (uten ingrediensdata). */
export const DETERMINISTIC_DISPLAY_UNITS = ["g", "ml", "ts", "ss"] as const;

/** Norsk konvensjon: 1 ts = 5 ml, 1 ss = 15 ml. */
export const ML_PER_TS = 5;
export const ML_PER_SS = 15;

export interface CanonicalQuantity {
  quantity: number;
  unit: CanonicalUnit;
}

/** Kontekst for omregning der visningsenheten krever ingrediensdata. */
export interface ConversionContext {
  /** Standardvekt per stykk i gram, brukt for `stk`-omregning. */
  gramPerPiece?: number;
}

/** Har visningsenheten en deterministisk omregning (uten ingrediensdata)? */
export function hasDeterministicConversion(unit: DisplayUnit): boolean {
  return (DETERMINISTIC_DISPLAY_UNITS as readonly string[]).includes(unit);
}

/**
 * Konverterer en visningsmengde til kanonisk mengde.
 *
 *  - g   -> g  (masse beholdes)
 *  - ml  -> ml (volum beholdes)
 *  - ts  -> ml (× 5)
 *  - ss  -> ml (× 15)
 *  - stk -> g  (× gramPerPiece, krever standardvekt)
 *
 * Merk: volum -> masse (ml -> g) krever tetthet og gjøres bevisst IKKE her i v1.
 * `stk` krever `context.gramPerPiece`; uten den kastes en feil, og kallere må i
 * stedet oppgi `canonicalQuantity` eksplisitt. Se docs/adr/0006.
 */
export function displayToCanonical(
  quantity: number,
  unit: DisplayUnit,
  context: ConversionContext = {},
): CanonicalQuantity {
  switch (unit) {
    case "g":
      return { quantity, unit: "g" };
    case "ml":
      return { quantity, unit: "ml" };
    case "ts":
      return { quantity: quantity * ML_PER_TS, unit: "ml" };
    case "ss":
      return { quantity: quantity * ML_PER_SS, unit: "ml" };
    case "stk": {
      if (context.gramPerPiece === undefined) {
        throw new Error(
          "stk krever standardvekt (gramPerPiece) eller eksplisitt canonicalQuantity for omregning til gram.",
        );
      }
      return { quantity: quantity * context.gramPerPiece, unit: "g" };
    }
  }
}
