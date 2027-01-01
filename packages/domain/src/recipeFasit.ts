import { z } from "zod";
import { groupEvidenceByIngredient, relevantDbAdminEvidence } from "./dbAdminEvidence";
import { EvidenceItem, EvidenceValueUnit } from "./evidence";
import { IngredientPriceSnapshot } from "./priceSnapshot";
import { RecipeIngredient, type Recipe } from "./recipe";
import { applyRecipeOverrideIfAny, type RecipeOverride } from "./recipeOverride";
import { stableJson } from "./stableJson";
import { IngredientWelfareSource } from "./welfareSource";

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

const FasitValues = z.partialRecord(FasitValueKey, FasitExpected);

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

/**
 * Forskjellen mellom et committet grunnlag og databasen, per nøkkel (ingrediens-id for pris og klima,
 * slug for oppskrifter, slag og ingrediens-id for ingrediensgrunnlaget).
 */
export interface FasitBasisDiff {
  /** Har kommet til siden eksporten. */
  added: string[];
  /** Er endret siden eksporten. */
  changed: string[];
  /** Har ikke lenger gjeldende data. */
  removed: string[];
}

/** Sammenligner versjonen per nøkkel. Tom diff = grunnlaget er gjeldende. */
export function diffFasitVersions(
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
): FasitBasisDiff {
  return {
    added: [...after.keys()].filter((id) => !before.has(id)).sort(),
    changed: [...after.keys()]
      .filter((id) => before.has(id) && before.get(id) !== after.get(id))
      .sort(),
    removed: [...before.keys()].filter((id) => !after.has(id)).sort(),
  };
}

/** Sammenligner prisrader på rad-id per ingrediens (radene er uforanderlige). */
export function diffFasitPriceBasis(
  committed: readonly IngredientPriceSnapshot[],
  current: readonly IngredientPriceSnapshot[],
): FasitBasisDiff {
  const versions = (rows: readonly IngredientPriceSnapshot[]) =>
    new Map(rows.map((row) => [row.ingredientId, row.id] as const));
  return diffFasitVersions(versions(committed), versions(current));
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

/**
 * Klimagrunnlaget fasiten er regnet mot (issue #635): DB-bevisene skåringen bruker
 * (`ingredient_admin_evidence`, avgrenset med `relevantDbAdminEvidence`), eksportert og committet.
 * Live-appen legger dem foran filbevisene; fasittesten gjør det samme med eksporten, så testen ser
 * samme klimatall og samme «mangler» som live-appen. `subjectId` står som i databasen (fil-id eller
 * database-UUID); id-broen brukes først når bevisene leses, som i live-appen.
 * Fil: `docs/scoring/fasit/grunnlag/klimabevis.json`.
 */
export const FasitClimateBasis = z
  .object({
    /** Når eksporten ble tatt (ISO). */
    exportedAt: z.string().min(1),
    /** Hvor bevisene kom fra. */
    source: z.string().min(1),
    /** Bevisene skåringen bruker, sortert på ingrediens-id og bevis-id. */
    evidence: z.array(EvidenceItem),
  })
  .strict()
  .superRefine((basis, ctx) => {
    if (relevantDbAdminEvidence(basis.evidence).length !== basis.evidence.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Grunnlaget har bevis skåringen ikke tar fra databasen (bare klima hører hjemme her).",
      });
    }
    const seen = new Set<string>();
    for (const item of basis.evidence) {
      if (seen.has(item.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Beviset ${item.id} står to ganger i grunnlaget.`,
        });
      }
      seen.add(item.id);
    }
  });
export type FasitClimateBasis = z.infer<typeof FasitClimateBasis>;

/**
 * Kildedyrene dyrevelferden regnes med (`ingredient_welfare_sources`), eksportert og committet. Live-appen legger dem
 * foran kodelista. Fasittesten måler ikke skårer, men simuleringen av «Mest for pengene» trenger etikkskåren leseren ser.
 * Fil: `docs/scoring/fasit/grunnlag/dyrevelferd.json`.
 */
export const FasitWelfareBasis = z
  .object({
    /** Når eksporten ble tatt (ISO). */
    exportedAt: z.string().min(1),
    /** Hvor radene kom fra. */
    source: z.string().min(1),
    /** Ett kildedyr per ingrediens, sortert på ingrediens-id. */
    welfareSources: z.array(IngredientWelfareSource),
  })
  .strict();
export type FasitWelfareBasis = z.infer<typeof FasitWelfareBasis>;

/** Sammenligner kildedyrene per ingrediens. */
export function diffFasitWelfareBasis(
  committed: readonly IngredientWelfareSource[],
  current: readonly IngredientWelfareSource[],
): FasitBasisDiff {
  const versions = (rows: readonly IngredientWelfareSource[]) =>
    new Map(rows.map((row) => [row.ingredientId, stableJson(row)] as const));
  return diffFasitVersions(versions(committed), versions(current));
}

/** Bygger et dyrevelferdsgrunnlag, sortert så samme rader alltid gir samme fil. */
export function buildFasitWelfareBasis(
  current: readonly IngredientWelfareSource[],
  exportedAt: string,
  source: string,
): FasitWelfareBasis {
  const welfareSources = [...current].sort((a, b) =>
    a.ingredientId < b.ingredientId ? -1 : a.ingredientId > b.ingredientId ? 1 : 0,
  );
  return FasitWelfareBasis.parse({ exportedAt, source, welfareSources });
}

/** DB-bevisene som hører hjemme i klimagrunnlaget, sortert så samme bevis alltid gir samme fil. */
function climateBasisEvidence(dbEvidence: readonly EvidenceItem[]): EvidenceItem[] {
  const key = (item: EvidenceItem) => `${item.subjectId} ${item.id}`;
  return relevantDbAdminEvidence(dbEvidence).sort((a, b) =>
    key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0,
  );
}

/**
 * Sammenligner klimabevis på INNHOLD per ingrediens: et bevis kan byttes ut med nytt tall under samme
 * id (`replace_ingredient_admin_evidence`), så id-ene alene avslører ikke en endring.
 */
export function diffFasitClimateBasis(
  committed: readonly EvidenceItem[],
  dbEvidence: readonly EvidenceItem[],
): FasitBasisDiff {
  const versions = (items: readonly EvidenceItem[]) =>
    new Map(
      [...groupEvidenceByIngredient(climateBasisEvidence(items))].map(
        ([ingredientId, own]) => [ingredientId, stableJson(own)] as const,
      ),
    );
  return diffFasitVersions(versions(committed), versions(dbEvidence));
}

/** Bygger et klimagrunnlag fra alle DB-bevisene (bevis skåringen ikke bruker, tas ikke med). */
export function buildFasitClimateBasis(
  dbEvidence: readonly EvidenceItem[],
  exportedAt: string,
  source: string,
): FasitClimateBasis {
  return FasitClimateBasis.parse({
    exportedAt,
    source,
    evidence: climateBasisEvidence(dbEvidence),
  });
}

/**
 * Oppskriftene fasiten kontrollerer, slik leseren får dem (issue #649): den publiserte oppskriften i
 * databasen med redaktørendringen (`recipe_overrides`) lagt på, samme regel som nettstedet. Fasiten låser
 * sine egne linjer; testen sammenligner dem med disse, så fasiten ikke kan være grønn på en annen
 * oppskrift enn den som vises. Ingrediens-id-ene er databasens (UUID). Oppskrifter som ikke er publisert
 * i databasen, er ikke med. Fil: `docs/scoring/fasit/grunnlag/oppskrifter.json`.
 */
export const FasitSiteRecipe = z
  .object({
    slug: z.string().min(1),
    servings: z.number().int().positive(),
    /** Om en redaktørendring er lagt på. */
    editorOverride: z.boolean(),
    ingredients: z.array(RecipeIngredient).min(1),
  })
  .strict();
export type FasitSiteRecipe = z.infer<typeof FasitSiteRecipe>;

export const FasitRecipeBasis = z
  .object({
    /** Når eksporten ble tatt (ISO). */
    exportedAt: z.string().min(1),
    /** Hvor oppskriftene kom fra. */
    source: z.string().min(1),
    /** Sortert på slug. */
    recipes: z.array(FasitSiteRecipe),
  })
  .strict();
export type FasitRecipeBasis = z.infer<typeof FasitRecipeBasis>;

/**
 * Oppskriftene slik leseren får dem, for slugene som har fasit. `toDbId` gjør en fil-id om til databasens
 * id: redaktørendringene er lagret på fil-id-er, oppskriftene i databasen på UUID-er.
 */
export function fasitSiteRecipes(
  dbRecipes: readonly Recipe[],
  overrides: readonly RecipeOverride[],
  slugs: ReadonlySet<string>,
  toDbId: (fileId: string) => string,
): FasitSiteRecipe[] {
  const byRecipeId = new Map(
    overrides.map((override) => [toDbId(override.recipeId), override] as const),
  );
  return dbRecipes
    .filter((recipe) => recipe.status === "published" && slugs.has(recipe.slug))
    .map((recipe) => {
      const effective = applyRecipeOverrideIfAny(recipe, byRecipeId);
      return FasitSiteRecipe.parse({
        slug: recipe.slug,
        servings: effective.servings,
        editorOverride: byRecipeId.has(recipe.id),
        ingredients: effective.ingredients.map((line) => ({
          ...line,
          ingredientId: toDbId(line.ingredientId),
        })),
      });
    })
    .sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
}

/** Sammenligner oppskriftene på innhold, per slug. */
export function diffFasitRecipeBasis(
  committed: readonly FasitSiteRecipe[],
  current: readonly FasitSiteRecipe[],
): FasitBasisDiff {
  const versions = (recipes: readonly FasitSiteRecipe[]) =>
    new Map(recipes.map((recipe) => [recipe.slug, stableJson(recipe)] as const));
  return diffFasitVersions(versions(committed), versions(current));
}
