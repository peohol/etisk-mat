import "server-only";
import type { EvidenceItem, Ingredient, IngredientCategory } from "@etisk-mat/domain";
import { IngredientGapDimension } from "@etisk-mat/domain";
import { loadActiveBorrowExpansion } from "@/lib/supabase/ingredient-data-borrow";
import { loadActiveWelfareExpansion } from "@/lib/supabase/ingredient-welfare-source";
import { loadActiveAdminEvidenceByIngredientId } from "@/lib/supabase/ingredient-admin-evidence";
import { loadPublishedIngredients } from "@/data/published-ingredients";
import { getLiveIngredients } from "@/data/live-ingredients";
import { publishedIngredientNutrition } from "@/data/published-ingredient-detail";
import { ingredientImpactScores } from "@/data/ingredient-impact";
import { ingredientPriceView } from "@/data/ingredient-price";
import type { BorrowExpansion } from "@/data/ingredient-data-borrow";
import { gapKey } from "@/data/agent-gap-fill-suggestions";
import { missingGapDimensions, type IngredientDimensionCoverage } from "@/data/ingredient-gaps-core";

/*
 * Fase 5 (omdefinert): systemet KJENNER hullene automatisk. Denne modulen beregner hvilke dimensjoner
 * (næring/miljø/dyrevelferd/pris) som mangler data per ingrediens, med NØYAKTIG samme signaler som
 * ingredienssiden bruker – så admin-oversikten og selve siden aldri er uenige. Ingen innmelding kreves;
 * et hull forsvinner av seg selv når dataen finnes. Den rene deteksjonskjernen bor i
 * `ingredient-gaps-core.ts` (uten server-avhengigheter, så den kan enhetstestes).
 *
 * «Ikke vurdert» vs. «ikke relevant» bevares: dyrevelferd teller kun som hull når den er RELEVANT
 * (animalsk); plante-ingredienser får aldri et velferds-hull.
 */

/** Én ingrediens med hull (kun ingredienser som mangler minst én dimensjon tas med). */
export interface IngredientGap {
  ingredientId: string;
  slug: string;
  name: string;
  category: IngredientCategory;
  missing: IngredientGapDimension[];
}

/**
 * De delte dekningsinngangene (DB∪seed per forespørsel): datalån-utvidelsen, kildedyr-velferdsbevisene og
 * de live admin-innlagte bevisene. Lastes én gang og gjenbrukes av BÅDE hull-beregningen og dekningsnøkkel-
 * beregningen, så de garantert måler dekning på nøyaktig samme grunnlag.
 */
interface CoverageInputs {
  borrowExpansion: BorrowExpansion;
  welfareEvidence: ReadonlyMap<string, EvidenceItem[]>;
  adminEvidence: ReadonlyMap<string, EvidenceItem[]>;
}

async function loadCoverageInputs(): Promise<CoverageInputs> {
  const [borrowExpansion, welfareExpansion, adminEvidence] = await Promise.all([
    loadActiveBorrowExpansion(),
    loadActiveWelfareExpansion(),
    loadActiveAdminEvidenceByIngredientId(),
  ]);
  return {
    borrowExpansion,
    welfareEvidence: welfareExpansion.welfareEvidenceByIngredientId,
    adminEvidence,
  };
}

/**
 * Dekningssignal for ÉN ingrediens, målt med NØYAKTIG de samme kildene og betingelsene som
 * ingredienssidens kort (datalån/kildedyr-utvidelser, admin-innlagte bevis, Kassalapp/admin-pris). Delt
 * mellom `computeIngredientGaps` og `computeCoveredDimensionKeys` så «mangler» og «finnes» aldri kan
 * sprike.
 */
function ingredientDimensionCoverage(
  ingredient: Ingredient,
  inputs: CoverageInputs,
): IngredientDimensionCoverage {
  const nutrition = publishedIngredientNutrition(
    ingredient,
    inputs.borrowExpansion,
    inputs.welfareEvidence,
  );
  const impact = ingredientImpactScores(ingredient, inputs.welfareEvidence, inputs.adminEvidence);
  const price = ingredientPriceView(ingredient.id, inputs.adminEvidence.get(ingredient.id) ?? []);
  return {
    hasNutrition: nutrition.evidence.length > 0,
    hasEnvironment: impact.environmentScore !== null,
    welfareApplicable: impact.welfareApplicable,
    hasWelfare: impact.welfareScore !== null,
    hasPrice: price !== null,
  };
}

/**
 * Beregner hull for HELE det publiserte ingrediens-korpuset (DB∪seed per forespørsel). Bruker de samme
 * data-kildene som ingredienssiden (datalån/kildedyr-utvidelser, admin-innlagte bevis, Kassalapp/admin-
 * pris), så oversikten er alltid i samsvar med den enkelte siden. Kun ingredienser med hull returneres,
 * sortert på navn.
 */
export async function computeIngredientGaps(): Promise<IngredientGap[]> {
  const [inputs, ingredients] = await Promise.all([loadCoverageInputs(), loadPublishedIngredients()]);

  const gaps: IngredientGap[] = [];
  for (const ingredient of ingredients) {
    const missing = missingGapDimensions(ingredientDimensionCoverage(ingredient, inputs));
    if (missing.length > 0) {
      gaps.push({
        ingredientId: ingredient.id,
        slug: ingredient.slug,
        name: ingredient.canonicalName,
        category: ingredient.category,
        missing,
      });
    }
  }
  return gaps.sort((a, b) => a.name.localeCompare(b.name, "nb"));
}

/** Ingrediensene vi kan måle dekning for: korpuset (DB∪seed) ∪ de live admin-opprettede radene. */
async function loadCoverableIngredients(): Promise<Ingredient[]> {
  const [corpus, live] = await Promise.all([loadPublishedIngredients(), getLiveIngredients()]);
  const byId = new Map<string, Ingredient>();
  for (const ingredient of corpus) byId.set(ingredient.id, ingredient);
  if (live.status === "ok") {
    for (const { ingredient } of live.items) byId.set(ingredient.id, ingredient);
  }
  return [...byId.values()];
}

/**
 * Id-ene til LIVE (UUID) ingredienser som har EGNE næringstall i databasen. Live ingredienser fyller ofte
 * næring direkte i DB (ikke via et datalån), og den korpus-baserte næringssjekken
 * (`publishedIngredientNutrition`) ser ikke det. Denne speiler nøyaktig hva live-detaljsiden
 * (`getLiveIngredientDetail`) viser som næring, så en live ingrediens med egne tall regnes som dekket.
 */
async function loadLiveNutritionIds(): Promise<ReadonlySet<string>> {
  const live = await getLiveIngredients();
  if (live.status !== "ok") return new Set();
  const ids = new Set<string>();
  for (const { ingredient, nutrition } of live.items) {
    if (Object.keys(nutrition).length > 0) ids.add(ingredient.id);
  }
  return ids;
}

/**
 * Dekningsnøkler (`gapKey(id, dimensjon)`) for HVER dimensjon som ALLEREDE er dekket, målt med nøyaktig
 * samme signaler som ingredienssiden / `computeIngredientGaps`. Dette er den AUTORITATIVE kilden til
 * «finnes dataen nå?»: de innebakte agent-forslagene (`agent-gap-fill-suggestions`) gates av dette settet
 * så admin ALDRI bes om å reviewe et «mangler …» for data som faktisk finnes (CLAUDE.md; ADR 0176). En
 * dimensjon regnes som dekket når den IKKE er blant `missingGapDimensions(...)` – dvs. samme definisjon
 * som hull-lista, bare invertert (velferd som ikke er relevant regnes derfor som «dekket», så et
 * velferdsforslag for en plante aldri overlever).
 *
 * Tar en valgfri ingrediensliste (kalleren har den ofte allerede – korpus ∪ live); utelatt laster vi
 * korpuset og de live radene selv.
 */
export async function computeCoveredDimensionKeys(
  ingredients?: Iterable<Ingredient>,
): Promise<Set<string>> {
  const [inputs, liveNutritionIds] = await Promise.all([
    loadCoverageInputs(),
    loadLiveNutritionIds(),
  ]);
  const list = ingredients ?? (await loadCoverableIngredients());
  const covered = new Set<string>();
  for (const ingredient of list) {
    const coverage = ingredientDimensionCoverage(ingredient, inputs);
    // Live ingredienser med egne DB-næringstall dekkes selv om den korpus-baserte sjekken ikke ser dem.
    const hasNutrition = coverage.hasNutrition || liveNutritionIds.has(ingredient.id);
    const missing = new Set(missingGapDimensions({ ...coverage, hasNutrition }));
    for (const dimension of IngredientGapDimension.options) {
      if (!missing.has(dimension)) covered.add(gapKey(ingredient.id, dimension));
    }
  }
  return covered;
}
