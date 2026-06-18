import { z } from "zod";
import { Id, IsoDateTime } from "./common";
import { CanonicalUnit, type CanonicalQuantity } from "./units";

/**
 * Admin-review-kø for UFULLSTENDIGE INGREDIENSER (ADR 0099, fase 3). To skjemaer:
 *
 *  - {@link IngredientCompletionTask}  – UTLEDET (ikke lagret) mangelliste for én ingrediens: hvilke
 *    EKSAKTE felt som mangler (ikke bare «miljødata»), Matvaretabellen-kandidater til radio-valg, og
 *    udefinerte enheter admin må definere. Bygges deterministisk fra gate-rapporten + ingrediens-
 *    utkast (gjøres i worker-CLI-en, slice 3b).
 *  - {@link IngredientCompletionDecision} – LAGRET beslutning per ingrediens i fil-køen
 *    (`data/pipeline/ingredient-completions/<id>.json`): per-felt valgt matvarekode | fritekst+kilde |
 *    «ikke mulig», pluss enhetsdefinisjoner (klype → g/ml). Realiseres av `complete-ingredients --apply`.
 *
 * «Ingen oppdiktede data» (ADR 0099): et fritekst-felt standardiseres av KI via fil-håndtrykk til et
 * kildebelagt domeneobjekt; mangler det kilde, må feltet merkes «ikke mulig».
 */

/** Dimensjonene en ufullstendig ingrediens kan mangle data i (norsk bokmål). */
export const CompletionDimension = z.enum(["ernæring", "miljø", "pris", "tetthet"]);
export type CompletionDimension = z.infer<typeof CompletionDimension>;

/**
 * EKSAKTE felt (ikke dimensjonsnavn) en ingrediens kan mangle. Ernæringsfeltene speiler de ni
 * `EvidenceValueUnit`-ene i Matvaretabellens `NUTRIENT_MAPPING`; miljøfeltene speiler P&N/AGRIBALYSE/
 * DeDuCE-delskårene (eutrofiering og forsuring buntes som ett felt, jf. environment@1.0.0); pris er
 * kr/kg (Kassalapp); tetthet er g/ml (vekt↔volum-omregning for ts/ss/ml-bruk).
 */
export const CompletionFieldKey = z.enum([
  // ernæring (de ni næringsenhetene fra NUTRIENT_MAPPING)
  "kcal",
  "kJ",
  "g_protein",
  "g_fat",
  "g_carbohydrate",
  "g_fiber",
  "g_sugar",
  "g_saturated_fat",
  "g_salt",
  // miljø (P&N / AGRIBALYSE / DeDuCE)
  "kg_co2e",
  "m2_land",
  "l_water_scarcity",
  "eutrofiering_forsuring",
  "biodiversity_risk",
  // pris (Kassalapp)
  "nok_per_kg",
  // tetthet (vekt↔volum)
  "g_per_ml",
]);
export type CompletionFieldKey = z.infer<typeof CompletionFieldKey>;

/** Metadata for ett mangel-felt: hvilken dimensjon det hører til + norsk etikett. */
export interface CompletionFieldMeta {
  dimension: CompletionDimension;
  label: string;
}

/** Kilden til sannhet for hvilke felt som finnes, hvilken dimensjon de hører til, og etikettene. */
export const COMPLETION_FIELDS: Record<CompletionFieldKey, CompletionFieldMeta> = {
  kcal: { dimension: "ernæring", label: "Energi (kcal)" },
  kJ: { dimension: "ernæring", label: "Energi (kJ)" },
  g_protein: { dimension: "ernæring", label: "Protein" },
  g_fat: { dimension: "ernæring", label: "Fett" },
  g_carbohydrate: { dimension: "ernæring", label: "Karbohydrat" },
  g_fiber: { dimension: "ernæring", label: "Kostfiber" },
  g_sugar: { dimension: "ernæring", label: "Sukkerarter" },
  g_saturated_fat: { dimension: "ernæring", label: "Mettet fett" },
  g_salt: { dimension: "ernæring", label: "Salt" },
  kg_co2e: { dimension: "miljø", label: "Klimagassutslipp (CO₂e)" },
  m2_land: { dimension: "miljø", label: "Arealbruk" },
  l_water_scarcity: { dimension: "miljø", label: "Vannknapphet" },
  eutrofiering_forsuring: { dimension: "miljø", label: "Eutrofiering og forsuring" },
  biodiversity_risk: { dimension: "miljø", label: "Biodiversitet" },
  nok_per_kg: { dimension: "pris", label: "Pris (kr/kg)" },
  g_per_ml: { dimension: "tetthet", label: "Tetthet (g/ml)" },
};

/** Alle feltnøkler i en stabil rekkefølge (definisjonsrekkefølgen i enum-et). */
export const COMPLETION_FIELD_KEYS = CompletionFieldKey.options;

/** Feltnøklene som hører til én dimensjon, i definisjonsrekkefølge. */
export function completionFieldKeysForDimension(
  dimension: CompletionDimension,
): CompletionFieldKey[] {
  return COMPLETION_FIELD_KEYS.filter((key) => COMPLETION_FIELDS[key].dimension === dimension);
}

/** Status for ett mangel-felt. */
export const CompletionFieldStatus = z.enum(["mangler", "fylt", "ikke_mulig"]);
export type CompletionFieldStatus = z.infer<typeof CompletionFieldStatus>;

/** Ett felt i mangellista, med utledet status. */
export const IngredientCompletionField = z.object({
  key: CompletionFieldKey,
  dimension: CompletionDimension,
  /** Norsk etikett (fra {@link COMPLETION_FIELDS}). */
  label: z.string().min(1),
  status: CompletionFieldStatus.default("mangler"),
});
export type IngredientCompletionField = z.infer<typeof IngredientCompletionField>;

/** En Matvaretabellen-kandidat til radio-valg (fra `bestAutoMatch().candidates`). */
export const CompletionFoodCandidate = z.object({
  /** Matvarekode (foodId). */
  foodId: z.string().min(1),
  foodName: z.string().min(1),
  /** Matche-score (informativ; høyere = bedre). */
  score: z.number(),
});
export type CompletionFoodCandidate = z.infer<typeof CompletionFoodCandidate>;

/** En udefinert enhet (klype/neve) admin må definere som g ELLER ml (ADR 0099 §6). */
export const CompletionUnknownUnit = z.object({
  /** Den udefinerte enheten slik den dukket opp, f.eks. «klype». */
  unit: z.string().min(1),
  /** Eksempel-oppskriftslinjer som bruker enheten (kontekst for admin). */
  exampleLines: z.array(z.string()).default([]),
});
export type CompletionUnknownUnit = z.infer<typeof CompletionUnknownUnit>;

/**
 * UTLEDET mangelliste for én ufullstendig ingrediens (ADR 0099). Lagres IKKE – bygges deterministisk
 * hver gang fra gate-rapporten + ingrediens-utkast. Driver både CLI-lista og web-review-siden.
 */
export const IngredientCompletionTask = z.object({
  ingredientId: Id,
  /** Lesbart navn (kanonisk navn hvis ingrediensen finnes, ellers id-en). */
  name: z.string().min(1),
  /** Eksakte felt med status «mangler»/«fylt»/«ikke mulig». */
  fields: z.array(IngredientCompletionField).default([]),
  /** Matvaretabellen-kandidater til ernærings-radioen (tom når ingen relevante treff). */
  candidates: z.array(CompletionFoodCandidate).default([]),
  /** Udefinerte enheter admin må definere (ADR 0099 §6). */
  unknownUnits: z.array(CompletionUnknownUnit).default([]),
  /** Oppskrifter som holdes tilbake på grunn av denne ingrediensen (kontekst). */
  blockedRecipeIds: z.array(Id).default([]),
});
export type IngredientCompletionTask = z.infer<typeof IngredientCompletionTask>;

/**
 * Admins valg for ETT manglende felt (ADR 0099 §7). «valgt matvarekode» for ernæring håndteres samlet
 * via {@link IngredientCompletionDecision.nutritionChoice}; her dekkes de to øvrige per-felt-utveiene:
 *  - `fritekst`: admin skriver data + kilde + forklaring som KI standardiserer (fil-håndtrykk).
 *  - `ikke_mulig`: feltet kan ikke fylles fra noen kilde; opplyses ærlig ved publisering.
 */
export const CompletionFieldDecision = z
  .object({
    key: CompletionFieldKey,
    kind: z.enum(["fritekst", "ikke_mulig"]),
    /** fritekst: admins rådata + kilde + forklaring (standardiseres av KI til kildebelagt bevis). */
    freeText: z.string().min(1).optional(),
    /** Valgfri begrunnelse (særlig nyttig ved «ikke mulig»). */
    rationale: z.string().min(1).optional(),
  })
  .superRefine((decision, ctx) => {
    if (decision.kind === "fritekst" && decision.freeText === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["freeText"],
        message: "kind 'fritekst' krever freeText (admins rådata + kilde).",
      });
    }
  });
export type CompletionFieldDecision = z.infer<typeof CompletionFieldDecision>;

/**
 * Admins radio-valg for ernæring: en Matvaretabellen-matvare som fyller alle ni næringsfeltene
 * deterministisk (samme mekanisme som auto-mappingen). «Annet» tilsvarer at dette utelates og
 * ernæringen i stedet dekkes av per-felt {@link CompletionFieldDecision}-er.
 */
export const CompletionNutritionChoice = z.object({
  /** Valgt matvarekode (foodId). */
  foodId: z.string().min(1),
  foodName: z.string().min(1).optional(),
  /** Valgfri begrunnelse for valget. */
  rationale: z.string().min(1).optional(),
});
export type CompletionNutritionChoice = z.infer<typeof CompletionNutritionChoice>;

/** Admins definisjon av en udefinert enhet (klype → g ELLER ml), ADR 0099 §6. */
export const CompletionUnitDefinition = z.object({
  /** Enheten som defineres, f.eks. «klype». */
  unit: z.string().min(1),
  /** Hva én av enheten tilsvarer i kanonisk enhet (g ELLER ml – ikke begge). */
  canonicalUnit: CanonicalUnit,
  /** Mengden i kanonisk enhet (f.eks. 0.4 g for «klype»). */
  amount: z.number().positive(),
  /** Kildebegrunnelse (påkrevd – «ingen verdi uten kilde/kuratering»). */
  rationale: z.string().min(1),
});
export type CompletionUnitDefinition = z.infer<typeof CompletionUnitDefinition>;

/**
 * LAGRET beslutning for én ufullstendig ingrediens (ADR 0099 §7). Én fil per ingrediens i fil-køen;
 * en ny beslutning ERSTATTER den forrige (upsert). `complete-ingredients --apply` realiserer den
 * (mapping/acquire/density/evidence) og frigir berørte oppskrifter (`blocked_on_ingredients →
 * canonicalized`).
 */
export const IngredientCompletionDecision = z.object({
  id: Id,
  /** Ingrediens-utkastets id (f.eks. «ing-limesaft»). Tekst-referanse, ikke FK. */
  ingredientId: Id,
  /** Radio-valg for ernæring (Matvaretabellen-matvare). Utelates ved «Annet»/ikke aktuelt. */
  nutritionChoice: CompletionNutritionChoice.optional(),
  /** Per-felt beslutninger (fritekst / ikke mulig) for felt som ikke dekkes av nutritionChoice. */
  fieldDecisions: z.array(CompletionFieldDecision).default([]),
  /** Enhetsdefinisjoner for udefinerte enheter (klype → g/ml). */
  unitDefinitions: z.array(CompletionUnitDefinition).default([]),
  /** Hvem som tok avgjørelsen (admin-identitet; valgfri mens admin er uautentisert). */
  reviewedBy: z.string().min(1).optional(),
  notes: z.string().min(1).optional(),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type IngredientCompletionDecision = z.infer<typeof IngredientCompletionDecision>;

/**
 * Slår en lagret beslutning sammen med mangellistas felt og returnerer feltene med oppdatert status:
 * et felt blir `fylt` når en Matvaretabellen-matvare er valgt (ernæring) eller admin har gitt fritekst,
 * og `ikke_mulig` når admin har merket det slik. Ren funksjon – brukes til å vise framdrift og til å
 * avgjøre om alle hull er avklart (`allCompletionFieldsResolved`).
 */
export function resolveCompletionFieldStatuses(
  fields: readonly IngredientCompletionField[],
  decision: IngredientCompletionDecision | undefined,
): IngredientCompletionField[] {
  const byKey = new Map<CompletionFieldKey, CompletionFieldDecision>();
  for (const fieldDecision of decision?.fieldDecisions ?? []) {
    byKey.set(fieldDecision.key, fieldDecision);
  }
  const nutritionFilled = decision?.nutritionChoice !== undefined;
  return fields.map((field) => {
    if (field.status === "fylt") return field;
    const fieldDecision = byKey.get(field.key);
    if (fieldDecision?.kind === "ikke_mulig") return { ...field, status: "ikke_mulig" as const };
    if (fieldDecision?.kind === "fritekst") return { ...field, status: "fylt" as const };
    if (field.dimension === "ernæring" && nutritionFilled) return { ...field, status: "fylt" as const };
    return field;
  });
}

/** Er alle felt avklart (ingen `mangler` igjen) etter at beslutningen er anvendt? Ren funksjon. */
export function allCompletionFieldsResolved(
  fields: readonly IngredientCompletionField[],
  decision: IngredientCompletionDecision | undefined,
): boolean {
  return resolveCompletionFieldStatuses(fields, decision).every((field) => field.status !== "mangler");
}

/**
 * Løser en mengde i en UDEFINERT enhet (ADR 0099 §6) til kanonisk masse via admins enhetsdefinisjon:
 * `quantity × amount` i den valgte kanoniske enheten (g ELLER ml – ikke begge). F.eks. «2 klyper»
 * med definisjonen «klype = 0,4 g» → 0,8 g. Ren funksjon. (Merk: validerte oppskriftslinjer bruker
 * i dag et lukket enhets-vokabular [g/ml/ts/ss/stk], så denne brukes når en udefinert enhet først
 * får et bærelag – mekanismen er på plass.)
 */
export function resolveUnitDefinitionMass(
  quantity: number,
  definition: Pick<CompletionUnitDefinition, "canonicalUnit" | "amount">,
): CanonicalQuantity {
  return { quantity: quantity * definition.amount, unit: definition.canonicalUnit };
}

/** Finner enhetsdefinisjonen for et udefinert enhetsnavn (uavhengig av store/små bokstaver). */
export function findUnitDefinition(
  unit: string,
  definitions: readonly CompletionUnitDefinition[],
): CompletionUnitDefinition | undefined {
  const needle = unit.toLowerCase().trim();
  return definitions.find((definition) => definition.unit.toLowerCase().trim() === needle);
}
