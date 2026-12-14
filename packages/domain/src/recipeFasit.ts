import { z } from "zod";
import { EvidenceValueUnit } from "./evidence";
import { IngredientPriceSnapshot } from "./priceSnapshot";
import { RecipeIngredient } from "./recipe";

/**
 * Uavhengig fasit for beregningene på hele oppskrifter (issue #603, AGENTS.md «Uavhengig fasit»).
 *
 * En fasitfil (`docs/scoring/fasit/<slug>.json`) inneholder forventede verdier som er regnet ut for
 * hånd fra kildetallene, uten å lese appens resultat. Hver verdi bærer kilde og synlig utregning, så
 * den kan etterprøves. Testene kjører appens vanlige beregning på de låste oppskriftslinjene og
 * sammenligner mot fasiten med eksplisitt toleranse. Format og arbeidsmåte: docs/scoring/fasit/README.md.
 */

/** Prisnøkler: hovedtall og typisk spenn (lav/høy), i kroner. */
export const FASIT_PRICE_KEYS = ["nok", "nok_low", "nok_high"] as const;

/** Hva en fasitverdi gjelder: et nærings-/miljøstoff (samme enhet som bevisene) eller pris. */
export const FasitValueKey = z.union([EvidenceValueUnit, z.enum(FASIT_PRICE_KEYS)]);
export type FasitValueKey = z.infer<typeof FasitValueKey>;

/**
 * Toleranse: verdien godtas når |app − fasit| ≤ max(relativ × |fasit|, absolutt). Minst én må oppgis
 * der toleransen står; ingen av dem betyr eksakt likhet, som sjelden er meningsfullt for flyttall.
 */
export const FasitTolerance = z
  .object({
    relative: z.number().min(0).max(1).optional(),
    absolute: z.number().min(0).optional(),
  })
  .strict()
  .refine((t) => t.relative !== undefined || t.absolute !== undefined, {
    message: "Toleransen må ha «relative» og/eller «absolute».",
  });
export type FasitTolerance = z.infer<typeof FasitTolerance>;

/**
 * Et kjent avvik: fasiten er riktig, men appen regner ennå annerledes, og saken som skal rette appen
 * er åpen. Testen krever da at appen FORTSATT avviker, så markøren fjernes når saken er løst. Bruk det
 * bare med en åpen sak; aldri for å skjule et avvik uten oppfølging.
 */
export const FasitKnownDeviation = z
  .object({
    /** Saken som skal rette appen, f.eks. «#622». */
    issue: z.string().regex(/^#\d+$/, "Oppgi saken som «#123»."),
    /** Hva appen gjør i dag, og hvorfor fasiten likevel er riktig. */
    description: z.string().min(1),
  })
  .strict();
export type FasitKnownDeviation = z.infer<typeof FasitKnownDeviation>;

/** Et forventet tall, med kilde og utregning. */
export const FasitNumber = z
  .object({
    value: z.number().min(0),
    /** Kildetallene verdien bygger på (kilde, kode/rad, versjon). */
    source: z.string().min(1),
    /** Utregningen steg for steg, så andre kan etterprøve den. */
    calculation: z.string().min(1),
    /** Overstyrer fasitfilas standardtoleranse for denne verdien. */
    tolerance: FasitTolerance.optional(),
    knownDeviation: FasitKnownDeviation.optional(),
  })
  .strict();
export type FasitNumber = z.infer<typeof FasitNumber>;

/** Forventet «mangler»: appen skal ikke vise et tall her (manglende er aldri 0, ADR 0074). */
export const FasitMissing = z
  .object({
    missing: z.literal(true),
    /** Hvorfor verdien mangler (f.eks. «ingen kildebelagt stk-vekt»). */
    reason: z.string().min(1),
    knownDeviation: FasitKnownDeviation.optional(),
  })
  .strict();
export type FasitMissing = z.infer<typeof FasitMissing>;

export const FasitExpected = z.union([FasitNumber, FasitMissing]);
export type FasitExpected = z.infer<typeof FasitExpected>;

const FasitValues = z.record(FasitValueKey, FasitExpected);

/** Én oppskriftslinje: linjen slik den sto da fasiten ble regnet ut, og forventet masse og bidrag. */
export const FasitLine = z
  .object({
    /** Den låste linjen (samme skjema som i oppskriften). Testen regner på akkurat denne linjen. */
    line: RecipeIngredient,
    /** Linjens masse i gram. */
    grams: FasitExpected,
    /** Linjens bidrag til hele oppskriften (ikke per porsjon), per nærings-/miljøstoff eller pris. */
    values: FasitValues.optional(),
  })
  .strict();
export type FasitLine = z.infer<typeof FasitLine>;

/** Forventet fullstendighet, eventuelt med et kjent avvik i appen. */
export const FasitCompletenessValue = z.union([
  z.boolean(),
  z.object({ complete: z.boolean(), knownDeviation: FasitKnownDeviation }).strict(),
]);
export type FasitCompletenessValue = z.infer<typeof FasitCompletenessValue>;

/**
 * Om tallet for dimensjonen er fullstendig (alle linjer har data eller er avgjort «ikke aktuelt»),
 * eller en delsum som appen skal merke med forbehold. `environment` gjelder klimatallet (kg CO2e),
 * som er miljøtallet fasiten regner ut.
 */
export const FasitCompleteness = z
  .object({
    nutrition: FasitCompletenessValue.optional(),
    environment: FasitCompletenessValue.optional(),
    price: FasitCompletenessValue.optional(),
  })
  .strict();
export type FasitCompleteness = z.infer<typeof FasitCompleteness>;

export const RecipeFasit = z
  .object({
    /** Oppskriftens slug i det publiserte korpuset (metadata hentes derfra; linjene er låst her). */
    recipeSlug: z.string().min(1),
    /** Hvem som regnet ut fasiten, og når. */
    preparedBy: z.string().min(1),
    /** Kildene og versjonene som er brukt (snapshot-fil, hentedato, versjon). */
    sources: z.array(z.string().min(1)).min(1),
    servings: z.number().int().positive(),
    /** Standardtoleranse for alle verdier i fila. */
    tolerance: FasitTolerance,
    lines: z.array(FasitLine).min(1),
    /** Forventede tall per porsjon. */
    perServing: FasitValues.optional(),
    completeness: FasitCompleteness.optional(),
    /** Fritekst: avvik mot appen, kjente begrensninger, åpne spørsmål. */
    notes: z.array(z.string().min(1)).optional(),
  })
  .strict();
export type RecipeFasit = z.infer<typeof RecipeFasit>;

export function isFasitMissing(expected: FasitExpected): expected is FasitMissing {
  return "missing" in expected;
}

/** Største tillatte avvik for en forventet verdi (|fasit| × relativ, eller absolutt, det største). */
export function allowedDeviation(expected: number, tolerance: FasitTolerance): number {
  return Math.max((tolerance.relative ?? 0) * Math.abs(expected), tolerance.absolute ?? 0);
}

/** Er app-verdien innenfor toleransen? */
export function isWithinTolerance(
  expected: number,
  actual: number,
  tolerance: FasitTolerance,
): boolean {
  return Math.abs(actual - expected) <= allowedDeviation(expected, tolerance) + Number.EPSILON;
}

/**
 * Prisgrunnlaget fasiten er regnet mot (issue #628): de gjeldende versjonerte prisradene i databasen
 * (`ingredient_price_snapshots`, ADR 0177), eksportert og committet. Live-appen legger disse radene
 * foran det committede Kassalapp-snapshotet; fasittesten gjør det samme med eksporten, så testen ser
 * samme pris som live-appen. Radene er uforanderlige (ny pris = ny rad), så id-ene alene sier om
 * eksporten fortsatt er gjeldende. Fil: `docs/scoring/fasit/grunnlag/prisrader.json`.
 */
export const FasitPriceBasis = z
  .object({
    /** Når eksporten ble tatt (ISO). */
    exportedAt: z.string().min(1),
    /** Hvor radene kom fra. */
    source: z.string().min(1),
    /** Gjeldende rad per ingrediens, sortert på ingrediens-id. */
    snapshots: z.array(IngredientPriceSnapshot),
  })
  .strict()
  .superRefine((basis, ctx) => {
    const seen = new Set<string>();
    for (const snapshot of basis.snapshots) {
      if (snapshot.retractedAt !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Raden for ${snapshot.ingredientId} er trukket tilbake og hører ikke hjemme i grunnlaget.`,
        });
      }
      if (seen.has(snapshot.ingredientId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `To rader for ${snapshot.ingredientId}; grunnlaget skal ha én gjeldende rad per ingrediens.`,
        });
      }
      seen.add(snapshot.ingredientId);
    }
  });
export type FasitPriceBasis = z.infer<typeof FasitPriceBasis>;

/** Forskjellen mellom et committet prisgrunnlag og de gjeldende radene, per ingrediens. */
export interface FasitPriceBasisDiff {
  /** Ingrediens-id-er som har fått pris siden eksporten. */
  added: string[];
  /** Ingrediens-id-er som har fått ny prisversjon siden eksporten. */
  changed: string[];
  /** Ingrediens-id-er som ikke lenger har gjeldende rad (trukket tilbake). */
  removed: string[];
}

/** Sammenligner på rad-id per ingrediens (radene er uforanderlige). Tom diff = grunnlaget er gjeldende. */
export function diffFasitPriceBasis(
  committed: readonly IngredientPriceSnapshot[],
  current: readonly IngredientPriceSnapshot[],
): FasitPriceBasisDiff {
  const before = new Map(committed.map((row) => [row.ingredientId, row.id] as const));
  const after = new Map(current.map((row) => [row.ingredientId, row.id] as const));
  const sorted = (ids: Iterable<string>) => [...ids].sort();
  return {
    added: sorted([...after.keys()].filter((id) => !before.has(id))),
    changed: sorted(
      [...after]
        .filter(([id, rowId]) => before.has(id) && before.get(id) !== rowId)
        .map(([id]) => id),
    ),
    removed: sorted([...before.keys()].filter((id) => !after.has(id))),
  };
}

/** Bygger et prisgrunnlag fra gjeldende rader, sortert så samme rader alltid gir samme fil. */
export function buildFasitPriceBasis(
  current: readonly IngredientPriceSnapshot[],
  exportedAt: string,
  source: string,
): FasitPriceBasis {
  const snapshots = [...current].sort((a, b) =>
    a.ingredientId < b.ingredientId ? -1 : a.ingredientId > b.ingredientId ? 1 : 0,
  );
  return FasitPriceBasis.parse({ exportedAt, source, snapshots });
}
