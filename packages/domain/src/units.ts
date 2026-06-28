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

/**
 * Volumterskel (ml) for visningsenheter (visjon, Fase 6): UNDER denne vises også ts/ss; VED/OVER vises
 * ml som hovedenhet (ts/ss er upraktisk for store volum). 60 ml = 4 ss.
 */
export const SMALL_VOLUME_ML_THRESHOLD = 60;

/** Ingrediensdata som muliggjør visning i flere enheter (tetthet, standardvekt). */
export interface IngredientUnitFacts {
  /** Tetthet (g/ml) – muliggjør masse↔volum-visning. */
  densityGramPerMl?: number;
  /** Standardvekt per stykk (g) – muliggjør stk↔g-visning. */
  gramPerPiece?: number;
  /**
   * Kildebelagte standardvekter per TELT DELENHET (g per fedd/skive/båt, ADR 0099/0123), nøklet på
   * delenhet-etiketten. Muliggjør delenhet↔g-visning. Skiller seg fra `gramPerPiece` (hel vare): en
   * delenhet bruker ALDRI hel-vare-vekten (ADR 0099).
   */
  gramPerCountedUnit?: Record<string, number>;
}

/** Én gyldig visning av en kanonisk mengde, med mengde i den enheten. */
export interface DisplayUnitOption {
  unit: DisplayUnit;
  /**
   * Telt DELENHET-etikett (fedd/skive/båt, ADR 0099/0123) når denne visningen er en delenhet. Da er
   * `unit` strukturelt `"stk"` (delenheten er et telt stykk i det kontrollerte enhetsvokabularet,
   * CLAUDE.md-prinsipp 7), men visningslaget bruker `countedUnit`-etiketten («2 fedd», ikke «2 stk»).
   * Uutfylt for vanlige enheter.
   */
  countedUnit?: string;
  /** Mengden i denne enheten (UAVRUNDET – visningslaget avrunder etter behov). */
  quantity: number;
  /** Hovedvisningen for den kanoniske mengden (g for masse, ml for volum). */
  primary: boolean;
  /**
   * Avhenger av ingrediensdata (tetthet/standardvekt). Visningslaget bør markere disse som anslag når
   * det underliggende tallet selv er et anslag (provenance) – funksjonen kjenner ikke kildekvaliteten.
   */
  derived: boolean;
}

/**
 * Er volumet (ml) «lite» (under terskelen) slik at ts/ss skal tilbys? Bruker en liten toleranse så et
 * tetthets-utledet volum som EGENTLIG er nøyaktig 60 ml ikke faller så vidt under terskelen pga.
 * flyttalls-avrunding (f.eks. `66 / 1.1 === 59.99999999999999`) og dermed feilaktig regnes som lite
 * (Codex P2). Nøyaktig 60 ml (innen toleranse) regnes som stort = kun ml.
 */
function isSmallVolume(ml: number): boolean {
  return ml < SMALL_VOLUME_ML_THRESHOLD - 1e-9;
}

/**
 * Gyldige visningsenheter for en kanonisk mengde (g/ml), med mengden i hver enhet (visjon-problem 5 /
 * Fase 6). Ren og deterministisk – tar ingrediensdata (tetthet/standardvekt) inn, henter ingenting.
 *
 * Regler:
 *  - Masse (`g`): `g` er hovedvisning. Med tetthet vises også `ml` (= g/tetthet); er volumet < 60 ml,
 *    også `ts`/`ss`. Med standardvekt vises også `stk` (= g/standardvekt).
 *  - Volum (`ml`): `ml` er hovedvisning. Er volumet < 60 ml, vises også `ts`/`ss` (deterministisk, ingen
 *    ingrediensdata). Med tetthet vises også `g` (= ml × tetthet).
 *
 * `ts`/`ss` fra et volum er deterministiske (`derived: false`); alt som krever tetthet/standardvekt er
 * `derived: true`. Ugyldig tetthet/standardvekt (≤ 0) ignoreres. Avrunding overlates til visningslaget.
 */
export function displayUnitOptions(
  canonical: CanonicalQuantity,
  facts: IngredientUnitFacts = {},
): DisplayUnitOption[] {
  const density =
    facts.densityGramPerMl !== undefined && facts.densityGramPerMl > 0
      ? facts.densityGramPerMl
      : undefined;
  const gramPerPiece =
    facts.gramPerPiece !== undefined && facts.gramPerPiece > 0 ? facts.gramPerPiece : undefined;
  const options: DisplayUnitOption[] = [];

  if (canonical.unit === "g") {
    const grams = canonical.quantity;
    options.push({ unit: "g", quantity: grams, primary: true, derived: false });
    if (density !== undefined) {
      const ml = grams / density;
      options.push({ unit: "ml", quantity: ml, primary: false, derived: true });
      if (isSmallVolume(ml)) {
        options.push({ unit: "ts", quantity: ml / ML_PER_TS, primary: false, derived: true });
        options.push({ unit: "ss", quantity: ml / ML_PER_SS, primary: false, derived: true });
      }
    }
    if (gramPerPiece !== undefined) {
      options.push({ unit: "stk", quantity: grams / gramPerPiece, primary: false, derived: true });
    }
    // Telte DELENHETER (ADR 0099/0123): én delenhet↔g-visning per kildebelagt standardvekt («2 fedd»
    // = grams / gramPerCountedUnit[fedd]). `unit` er strukturelt «stk»; etiketten er delenheten.
    // Hel-vare-vekten (`gramPerPiece`) brukes ALDRI for en delenhet (egne, distinkte alternativer).
    for (const [name, weight] of Object.entries(facts.gramPerCountedUnit ?? {})) {
      if (weight > 0) {
        options.push({
          unit: "stk",
          countedUnit: name,
          quantity: grams / weight,
          primary: false,
          derived: true,
        });
      }
    }
    return options;
  }

  const ml = canonical.quantity;
  options.push({ unit: "ml", quantity: ml, primary: true, derived: false });
  if (isSmallVolume(ml)) {
    options.push({ unit: "ts", quantity: ml / ML_PER_TS, primary: false, derived: false });
    options.push({ unit: "ss", quantity: ml / ML_PER_SS, primary: false, derived: false });
  }
  if (density !== undefined) {
    options.push({ unit: "g", quantity: ml * density, primary: false, derived: true });
  }
  return options;
}
