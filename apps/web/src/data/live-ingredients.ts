// Server-side lesing av ingredienser (med næringstall per 100 g) fra Supabase.
//
// VIKTIG: Bruker service-role-klienten (omgår RLS) og skal ALDRI importeres fra en klientkomponent
// ("use client"). Kun fra server-komponenter. Defensiv guard kaster ved bruk i nettleser.
//
// Når miljøvariablene ikke er satt (lokalt/CI uten secrets) returneres `not_configured` slik at siden
// viser en tydelig melding i stedet for å feile. Reelle feil fanges og logges KUN server-side.

import type { Ingredient, Score } from "@etisk-mat/domain";
import {
  createSupabaseEvidenceItemStore,
  createSupabaseServerClient,
  fromEvidenceItemRow,
  SupabaseIngredientRepository,
  SupabaseSourceSnapshotRepository,
} from "@etisk-mat/repository";
import { ingredientHealthScore } from "@etisk-mat/scoring";

/** Næringstall per 100 g for én ingrediens, nøklet på `EvidenceValueUnit` (f.eks. `g_protein`). */
export type NutritionPer100g = Partial<Record<string, number>>;

export interface LiveIngredientView {
  ingredient: Ingredient;
  /** Per-100g-verdier fra `health`-bevis (kcal/kJ + gram-makroer). Tom hvis ingen bevis. */
  nutrition: NutritionPer100g;
}

export type LiveIngredientsResult =
  | { status: "not_configured" }
  | { status: "error" }
  | { status: "ok"; items: LiveIngredientView[] };

/** Leser ingredienser + per-100g-næringstall fra databasen. Kaster aldri – returnerer en tilstand. */
export async function getLiveIngredients(): Promise<LiveIngredientsResult> {
  if (typeof window !== "undefined") {
    throw new Error("getLiveIngredients er kun server-side (service-role).");
  }

  // Speil URL-oppløsningen i createSupabaseServerClient (SUPABASE_URL ?? NEXT_PUBLIC_SUPABASE_URL),
  // ellers ville et miljø som kun setter NEXT_PUBLIC_SUPABASE_URL feilaktig gi `not_configured`.
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return { status: "not_configured" };
  }

  try {
    const client = createSupabaseServerClient();
    const ingredients = await SupabaseIngredientRepository.fromSupabaseClient(client).list();
    const nutritionBySubject = await readNutritionPer100g(client);

    const items: LiveIngredientView[] = ingredients
      .map((ingredient) => ({
        ingredient,
        nutrition: nutritionBySubject.get(ingredient.id) ?? {},
      }))
      // Deterministisk visningsrekkefølge (norsk sortering på navn).
      .sort((a, b) => a.ingredient.canonicalName.localeCompare(b.ingredient.canonicalName, "nb"));

    return { status: "ok", items };
  } catch (error) {
    // Detaljen kan inneholde interne tabell-/RPC-navn (service-role) – logg KUN server-side, og
    // returner en generisk tilstand slik at brukeren aldri ser implementasjonsdetaljer.
    console.error("Feil ved henting av ingredienser fra Supabase:", error);
    return { status: "error" };
  }
}

/** Ett næringsbevis (per 100 g) med sporbarhet: verdi, kilde-påstand, confidence og notat. */
export interface NutritionEvidenceDetail {
  valueUnit: string;
  value: number;
  /** Kilde-påstanden, f.eks. «Protein: 13.5 g per 100 g (Matvaretabellen, matvare 05.003)». */
  claim: string;
  confidence: number;
  notes: string | null;
}

export interface LiveIngredientDetail {
  ingredient: Ingredient;
  /** Per-100g `health`-bevis for ingrediensen, i visningsrekkefølge. */
  evidence: NutritionEvidenceDetail[];
  /**
   * Helseskår beregnet server-side fra bevisene over (`health@1.2.0` ved utvidet næringsdata, ellers
   * `health@1.1.0` – ADR 0100). `null` når ingrediensen ikke har helsebevis (da vises «ikke vurdert»
   * i stedet for en intetsigende gulv-skår).
   */
  healthScore: Score | null;
}

export type LiveIngredientDetailResult =
  | { status: "not_configured" }
  | { status: "error" }
  | { status: "not_found" }
  | { status: "ok"; detail: LiveIngredientDetail };

/** Visningsrekkefølge på detaljsiden: energi → makroer → mikronæring (ADR 0100). */
const EVIDENCE_UNIT_ORDER = [
  "kcal",
  "kJ",
  "g_protein",
  "g_fat",
  "g_saturated_fat",
  "g_carbohydrate",
  "g_total_sugar",
  "g_added_sugar",
  "g_fiber",
  "g_salt",
  "mg_iron",
  "mg_zinc",
  "mg_calcium",
  "mg_magnesium",
  "mg_potassium",
  "µg_folate",
  "µg_b12",
  "µg_vitamin_d",
  "mg_vitamin_c",
  "mg_vitamin_e",
  "µg_vitamin_a_rae",
  "µg_iodine",
  "µg_selenium",
  // Legacy: vises bare når g_total_sugar mangler.
  "g_sugar",
];

/** Dropp redundant legacy `g_sugar` når `g_total_sugar` finnes (samme verdi, ADR 0100). */
function dropRedundantLegacySugar<T extends { valueUnit: string }>(rows: T[]): T[] {
  const hasTotal = rows.some((r) => r.valueUnit === "g_total_sugar");
  return hasTotal ? rows.filter((r) => r.valueUnit !== "g_sugar") : rows;
}

/**
 * Leser én ingrediens (på slug) med alle dens per-100g `health`-bevis, inkludert kilde-påstand og
 * confidence per verdi. Kaster aldri – returnerer en forklarende tilstand.
 */
export async function getLiveIngredientDetail(slug: string): Promise<LiveIngredientDetailResult> {
  if (typeof window !== "undefined") {
    throw new Error("getLiveIngredientDetail er kun server-side (service-role).");
  }

  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return { status: "not_configured" };
  }

  try {
    const client = createSupabaseServerClient();
    const ingredients = await SupabaseIngredientRepository.fromSupabaseClient(client).list();
    const ingredient = ingredients.find((candidate) => candidate.slug === slug);
    if (ingredient === undefined) {
      return { status: "not_found" };
    }

    const rows = await createSupabaseEvidenceItemStore(client).selectAll();
    const evidence: NutritionEvidenceDetail[] = dropRedundantLegacySugar(
      rows
        .filter(
          (row) =>
            row.subject_type === "ingredient" &&
            row.subject_id === ingredient.id &&
            row.dimension === "health" &&
            row.value_basis === "per_100g" &&
            row.value_unit !== null &&
            row.value !== null,
        )
        .map((row) => ({
          valueUnit: row.value_unit as string,
          value: row.value as number,
          claim: row.claim,
          confidence: row.confidence,
          notes: row.notes,
        })),
    ).sort((a, b) => orderIndex(a.valueUnit) - orderIndex(b.valueUnit));

    // Helseskår fra de samme bevisene: map rader -> validerte EvidenceItem (krever kilde-snapshot)
    // og kjør den godkjente formelen. Kun når det finnes helsebevis; ellers null («ikke vurdert»).
    let healthScore: Score | null = null;
    const healthRows = rows.filter(
      (row) =>
        row.subject_type === "ingredient" &&
        row.subject_id === ingredient.id &&
        row.dimension === "health",
    );
    if (healthRows.length > 0) {
      const snapshots = await SupabaseSourceSnapshotRepository.fromSupabaseClient(client).list();
      const snapshotById = new Map(snapshots.map((snapshot) => [snapshot.id, snapshot]));
      const items = healthRows.flatMap((row) => {
        const source = snapshotById.get(row.source_snapshot_id);
        // Bevis uten oppløselig kilde-snapshot brukes ikke i skåring (provenance-krav).
        return source ? [fromEvidenceItemRow(row, source)] : [];
      });
      if (items.length > 0) {
        // health@1.2.0 (nutrient profiling) ved utvidet næringsdata, ellers health@1.1.0 (ADR 0100).
        const computed = ingredientHealthScore({ ingredient, evidence: items });
        // Vis kun når formelen faktisk BRUKTE bevis (ellers en misvisende gulv-skår).
        healthScore = computed.explanation.evidenceIds.length > 0 ? computed : null;
      }
    }

    return { status: "ok", detail: { ingredient, evidence, healthScore } };
  } catch (error) {
    console.error("Feil ved henting av ingrediensdetalj fra Supabase:", error);
    return { status: "error" };
  }
}

/** Sorteringsindeks for en næringsenhet; ukjente enheter havner sist. */
function orderIndex(unit: string): number {
  const index = EVIDENCE_UNIT_ORDER.indexOf(unit);
  return index === -1 ? EVIDENCE_UNIT_ORDER.length : index;
}

/**
 * Henter alle næringsbevis i én spørring (unngår N+1) og bygger et oppslag
 * `ingredientId → { value_unit → verdi }` for `health`-bevis oppgitt per 100 g.
 */
async function readNutritionPer100g(
  client: ReturnType<typeof createSupabaseServerClient>,
): Promise<Map<string, NutritionPer100g>> {
  const rows = await createSupabaseEvidenceItemStore(client).selectAll();
  const bySubject = new Map<string, NutritionPer100g>();
  for (const row of rows) {
    // Bevistabellen er polymorf: ta KUN ingrediens-bevis (samme kontrakt som health-skåringen),
    // ellers kunne et oppskrifts-bevis med samme UUID havne på et ingredienskort.
    if (row.subject_type !== "ingredient") continue;
    if (row.dimension !== "health" || row.value_basis !== "per_100g") continue;
    if (row.subject_id === null || row.value_unit === null || row.value === null) continue;
    const nutrition = bySubject.get(row.subject_id) ?? {};
    nutrition[row.value_unit] = row.value;
    bySubject.set(row.subject_id, nutrition);
  }
  return bySubject;
}
