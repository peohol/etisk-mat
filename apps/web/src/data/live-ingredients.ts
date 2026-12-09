// Server-side lesing av ingredienser (med næringstall per 100 g) fra Supabase.
//
// VIKTIG: Bruker service-role-klienten (omgår RLS) og skal ALDRI importeres fra en klientkomponent
// ("use client"). Kun fra server-komponenter. Defensiv guard kaster ved bruk i nettleser.
//
// Når miljøvariablene ikke er satt (lokalt/CI uten secrets) returneres `not_configured` slik at siden
// viser en tydelig melding i stedet for å feile. Reelle feil fanges og logges KUN server-side.

import { cache } from "react";
import type { EvidenceItem, Ingredient, Score } from "@etisk-mat/domain";
import {
  createSupabaseEvidenceItemStore,
  createSupabaseServerClient,
  fromEvidenceItemRow,
  SupabaseIngredientRepository,
  SupabaseSourceSnapshotRepository,
} from "@etisk-mat/repository";
import { ingredientHealthScore } from "@etisk-mat/scoring";
import {
  impactScoresFromEvidence,
  type IngredientImpactScores,
} from "@/data/ingredient-impact";
import { priceViewFromEvidence, type IngredientPriceView } from "@/data/ingredient-price";
import { loadActivePriceExpansion } from "@/lib/supabase/ingredient-price-snapshot";
import type { IngredientDimensionCoverage } from "@/data/ingredient-gaps-core";
import { resolveIngredientStorageId } from "@/data/ingredient-registry";
import { loadDeletedIngredientKeys } from "@/lib/supabase/ingredient-admin-state";
import { loadActiveAdminEvidenceByIngredientId } from "@/lib/supabase/ingredient-admin-evidence";

/**
 * Lagrings-id-ene (uuid) til admin-slettede katalog-ingredienser (ADR 0167) – utledet fra de slettede
 * FIXTURE-id-ene. En katalog-ingrediens sin `ingredients`-rad kan i prinsippet gjenoppstå (f.eks. hvis
 * dev-seed-verktøyene kjøres på nytt); denne filteret sørger for at den likevel forblir usynlig overalt
 * som leser direkte fra `ingredients` (ikke bare i den fixture-drevne katalogen), så «slettet» faktisk
 * betyr slettet.
 */
async function loadDeletedIngredientStorageIds(): Promise<ReadonlySet<string>> {
  const deletedKeys = await loadDeletedIngredientKeys();
  if (deletedKeys.size === 0) return deletedKeys;
  return new Set([...deletedKeys].map(resolveIngredientStorageId));
}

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

/**
 * Leser ingredienser + per-100g-næringstall fra databasen. Kaster aldri – returnerer en tilstand.
 * Request-memoisert (`react`-cache): flere kall innen én forespørsel (f.eks. ingredienslisten OG
 * dekningsberegningen i «Mangler») deler ett DB-oppslag i stedet for å spørre på nytt.
 */
export const getLiveIngredients = cache(async (): Promise<LiveIngredientsResult> => {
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
    const [ingredients, deletedStorageIds] = await Promise.all([
      SupabaseIngredientRepository.fromSupabaseClient(client).list(),
      loadDeletedIngredientStorageIds(),
    ]);
    const nutritionBySubject = await readNutritionPer100g(client);

    const items: LiveIngredientView[] = ingredients
      .filter((ingredient) => !deletedStorageIds.has(ingredient.id))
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
});

/**
 * Dekningssignal (næring/miljø/velferd/pris) per LIVE ingrediens, utledet fra NØYAKTIG de samme bevisene
 * som live-detaljsiden (`getLiveIngredientDetail` → `deriveLiveIngredientDimensions`): ingrediensens egne
 * rader i hovedbevis-tabellen union de admin-godkjente «fyll hull»-bevisene. «Mangler»-oversikten bruker
 * dette til å avgjøre at en live ingrediens ALLEREDE er i orden, så den aldri viser et foreldet forslag
 * for en dimensjon live-siden viser som dekket (ADR 0176; Codex-oppfølging).
 *
 * Kun ingredienser med EGNE hovedbevis-rader tas med. Korpus-ingredienser har ingen bevisrader i DB (kun
 * den statiske Matvaretabellen-importen), så de utelates her og faller korrekt tilbake til korpus-stien i
 * `computeCoveredDimensionKeys`. Tom map når DB ikke er konfigurert eller ved feil – aldri en krasj.
 */
export const loadLiveIngredientCoverage = cache(
  async (): Promise<ReadonlyMap<string, IngredientDimensionCoverage>> => {
    const empty: ReadonlyMap<string, IngredientDimensionCoverage> = new Map();
    const live = await getLiveIngredients();
    if (live.status !== "ok" || live.items.length === 0) return empty;

    try {
      const client = createSupabaseServerClient();
      const [adminEvidenceByIngredientId, rows, prices] = await Promise.all([
        loadActiveAdminEvidenceByIngredientId(),
        createSupabaseEvidenceItemStore(client).selectWhere({ subjectType: "ingredient" }),
        loadActivePriceExpansion(),
      ]);

      // Grupper hovedbevisene per ingrediens (kun bevis med oppløselig kilde-snapshot, jf. detaljstien).
      const itemsBySubject = new Map<string, EvidenceItem[]>();
      if (rows.length > 0) {
        const snapshots = await SupabaseSourceSnapshotRepository.fromSupabaseClient(client).list();
        const snapshotById = new Map(snapshots.map((snapshot) => [snapshot.id, snapshot]));
        for (const row of rows) {
          const source = snapshotById.get(row.source_snapshot_id);
          if (source === undefined) continue;
          const item = fromEvidenceItemRow(row, source);
          if (item.subjectId === undefined) continue;
          const list = itemsBySubject.get(item.subjectId) ?? [];
          list.push(item);
          itemsBySubject.set(item.subjectId, list);
        }
      }

      const coverage = new Map<string, IngredientDimensionCoverage>();
      for (const { ingredient } of live.items) {
        const mainItems = itemsBySubject.get(ingredient.id) ?? [];
        if (mainItems.length === 0) continue; // ingen egne hovedbevis → korpus-fallback
        // Union inn admin-godkjente bevis (dedup på id), nøyaktig som detaljstien.
        const adminItems = adminEvidenceByIngredientId.get(ingredient.id) ?? [];
        const seenIds = new Set(mainItems.map((item) => item.id));
        const merged = [...mainItems, ...adminItems.filter((item) => !seenIds.has(item.id))];
        const { evidence, impact, priceView } = deriveLiveIngredientDimensions(ingredient, merged);
        coverage.set(ingredient.id, {
          hasNutrition: evidence.length > 0,
          hasEnvironment: impact.environmentScore !== null,
          welfareApplicable: impact.welfareApplicable,
          hasWelfare: impact.welfareScore !== null,
          // Versjonerte prisrader (ADR 0177) teller også for live-ingredienser, som på detaljsiden.
          hasPrice: priceView !== null || prices.observationByIngredientId.has(ingredient.id),
        });
      }
      return coverage;
    } catch (error) {
      console.error("Feil ved henting av live dekningssignal fra Supabase:", error);
      return empty;
    }
  },
);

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
  /**
   * Miljø-/dyrevelferdsskår fra ingrediensens `environment`/`welfare`-bevis i databasen (Fase 5). For en
   * LIVE ingrediens (ikke i det publiserte korpuset) ligger disse bevisene kun i Supabase, så katalog-
   * stiens statiske `@etisk-mat/impact`-datasett (nøklet på korpus-id) treffer dem ikke – derfor hentes
   * de her, korpus-uavhengig.
   */
  impact: IngredientImpactScores;
  /** Pris (kr/kg) fra ingrediensens `price`-bevis i databasen, eller `null` uten brukbar prisrad. */
  priceView: IngredientPriceView | null;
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
 * Utleder PURT alle dimensjons-visninger/-skår for en live ingrediens fra dens validerte bevis (alle
 * dimensjoner – `health`/`environment`/`welfare`/`price`). Trukket ut fra `getLiveIngredientDetail` så
 * routingen kan testes uten Supabase. Ren funksjon; ingen database/nettverk.
 *
 *  - Næringstabell + helseskår: fra `health`-bevisene (samme `health@1.x`-formel som korpus-stien).
 *  - Miljø/dyrevelferd: via `impactScoresFromEvidence` (samme kjerne som katalog-stien), men matet med
 *    DATABASENS bevis i stedet for de statiske impact-datasettene – så en live ingrediens (egne
 *    UUID-er, ikke i korpuset) faktisk får miljø/velferd når Supabase har bevis.
 *  - Pris: via `priceViewFromEvidence` (kr/kg fra `price`-bevis), kilde bevart.
 */
export function deriveLiveIngredientDimensions(
  ingredient: Ingredient,
  items: readonly EvidenceItem[],
): {
  evidence: NutritionEvidenceDetail[];
  healthScore: Score | null;
  impact: IngredientImpactScores;
  priceView: IngredientPriceView | null;
} {
  const healthItems = items.filter((item) => item.dimension === "health");
  const environmentItems = items.filter((item) => item.dimension === "environment");
  const welfareItems = items.filter((item) => item.dimension === "welfare");
  const priceItems = items.filter((item) => item.dimension === "price");

  // Næringstabellen: per-100g `health`-bevis i visningsrekkefølge (samme som korpus-stien).
  const evidence: NutritionEvidenceDetail[] = dropRedundantLegacySugar(
    healthItems
      .filter(
        (item) =>
          item.valueBasis === "per_100g" &&
          item.valueUnit !== undefined &&
          item.value !== undefined,
      )
      .map((item) => ({
        valueUnit: item.valueUnit as string,
        value: item.value as number,
        claim: item.claim,
        confidence: item.confidence,
        notes: item.notes ?? null,
      })),
  ).sort((a, b) => orderIndex(a.valueUnit) - orderIndex(b.valueUnit));

  // Helseskår: kun når formelen faktisk BRUKTE bevis (ellers en misvisende gulv-skår).
  let healthScore: Score | null = null;
  if (healthItems.length > 0) {
    // health@1.2.0 (nutrient profiling) ved utvidet næringsdata, ellers health@1.1.0 (ADR 0100).
    const computed = ingredientHealthScore({ ingredient, evidence: [...healthItems] });
    healthScore = computed.explanation.evidenceIds.length > 0 ? computed : null;
  }

  const impact = impactScoresFromEvidence(ingredient, environmentItems, welfareItems);
  const priceView = priceViewFromEvidence(priceItems);

  return { evidence, healthScore, impact, priceView };
}

/**
 * Leser én ingrediens (på slug) med ALLE dens kildebelagte bevis (næring/miljø/velferd/pris) og
 * tilhørende skår/visninger. Kaster aldri – returnerer en forklarende tilstand.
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
    const [ingredients, deletedStorageIds, adminEvidenceByIngredientId] = await Promise.all([
      SupabaseIngredientRepository.fromSupabaseClient(client).list(),
      loadDeletedIngredientStorageIds(),
      // Admin-godkjente «fyll hull»-bevis (pris/miljø) ligger i en EGEN tabell (`ingredient_admin_evidence`),
      // ikke i hoved-bevistabellen. Katalog-stien union-er dem inn; live-stien må gjøre det samme, ellers
      // vises et godkjent forslag ALDRI for en live (UUID) ingrediens (repo-eiers «ingenting vises»-feil).
      loadActiveAdminEvidenceByIngredientId(),
    ]);
    const ingredient = ingredients.find(
      (candidate) => candidate.slug === slug && !deletedStorageIds.has(candidate.id),
    );
    if (ingredient === undefined) {
      return { status: "not_found" };
    }

    // Avgrenset uttrekk: ALLE dimensjoners bevis for DENNE ingrediensen (ikke hele bevistabellen) – så
    // miljø/velferd/pris vises korpus-uavhengig (Fase 5), ikke bare næring.
    const rows = await createSupabaseEvidenceItemStore(client).selectWhere({
      subjectType: "ingredient",
      subjectId: ingredient.id,
    });

    // Map rader -> validerte EvidenceItem (krever oppløselig kilde-snapshot; bevis uten kilde brukes
    // ikke, provenance-krav). Snapshotene hentes bare når det faktisk finnes bevis.
    let items: EvidenceItem[] = [];
    if (rows.length > 0) {
      const snapshots = await SupabaseSourceSnapshotRepository.fromSupabaseClient(client).list();
      const snapshotById = new Map(snapshots.map((snapshot) => [snapshot.id, snapshot]));
      items = rows.flatMap((row) => {
        const source = snapshotById.get(row.source_snapshot_id);
        return source ? [fromEvidenceItemRow(row, source)] : [];
      });
    }

    // Union inn de admin-godkjente bevisene for DENNE ingrediensen (dedupliser på id), så et godkjent
    // «fyll hull»-forslag (miljø/pris) faktisk teller i skåren – nøyaktig som på katalog-stien.
    const adminItems = adminEvidenceByIngredientId.get(ingredient.id) ?? [];
    const seenIds = new Set(items.map((item) => item.id));
    const mergedItems = [...items, ...adminItems.filter((item) => !seenIds.has(item.id))];

    const { evidence, healthScore, impact, priceView } = deriveLiveIngredientDimensions(
      ingredient,
      mergedItems,
    );

    return { status: "ok", detail: { ingredient, evidence, healthScore, impact, priceView } };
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
  // Avgrenset uttrekk i databasen (per_100g helse-bevis for ingredienser) i stedet for
  // full-tabell-skann + JS-filtrering. Bevistabellen er polymorf, så vi holder oss til
  // ingrediens-bevis – ellers kunne et oppskrifts-bevis med samme UUID havne på et ingredienskort.
  const rows = await createSupabaseEvidenceItemStore(client).selectWhere({
    subjectType: "ingredient",
    dimension: "health",
    valueBasis: "per_100g",
  });
  const bySubject = new Map<string, NutritionPer100g>();
  for (const row of rows) {
    if (row.subject_id === null || row.value_unit === null || row.value === null) continue;
    const nutrition = bySubject.get(row.subject_id) ?? {};
    nutrition[row.value_unit] = row.value;
    bySubject.set(row.subject_id, nutrition);
  }
  return bySubject;
}
