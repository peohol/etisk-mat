import "server-only";
import type { EvidenceItem, Ingredient, IngredientCategory } from "@etisk-mat/domain";
import { IngredientGapDimension } from "@etisk-mat/domain";
import { loadActiveBorrowExpansion } from "@/lib/supabase/ingredient-data-borrow";
import { loadActiveWelfareExpansion } from "@/lib/supabase/ingredient-welfare-source";
import { loadActiveAdminEvidenceByIngredientId } from "@/lib/supabase/ingredient-admin-evidence";
import { loadGapCatalogueIngredients } from "@/data/published-ingredients";
import { getLiveIngredients, loadLiveIngredientCoverage } from "@/data/live-ingredients";
import { publishedIngredientNutrition } from "@/data/published-ingredient-detail";
import { ingredientImpactScores } from "@/data/ingredient-impact";
import { ingredientPriceView } from "@/data/ingredient-price";
import type { PriceExpansion } from "@etisk-mat/public-data";
import { loadActivePriceExpansion } from "@/lib/supabase/ingredient-price-snapshot";
import type { BorrowExpansion } from "@/data/ingredient-data-borrow";
import { gapKey } from "@/data/agent-gap-fill-suggestions";
import {
  missingGapDimensions,
  withoutClosedGaps,
  type IngredientDimensionCoverage,
} from "@/data/ingredient-gaps-core";
import { loadClosedGapKeys } from "@/lib/supabase/gap-not-applicable";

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
  prices: PriceExpansion;
}

async function loadCoverageInputs(): Promise<CoverageInputs> {
  const [borrowExpansion, welfareExpansion, adminEvidence, prices] = await Promise.all([
    loadActiveBorrowExpansion(),
    loadActiveWelfareExpansion(),
    loadActiveAdminEvidenceByIngredientId(),
    loadActivePriceExpansion(),
  ]);
  return {
    borrowExpansion,
    welfareEvidence: welfareExpansion.welfareEvidenceByIngredientId,
    adminEvidence,
    prices,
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
  const price = ingredientPriceView(
    ingredient.id,
    inputs.adminEvidence.get(ingredient.id) ?? [],
    inputs.prices,
  );
  return {
    hasNutrition: nutrition.evidence.length > 0,
    hasEnvironment: impact.environmentScore !== null,
    welfareApplicable: impact.welfareApplicable,
    hasWelfare: impact.welfareScore !== null,
    hasPrice: price !== null,
  };
}

/**
 * Beregner hull for HELE det publiserte ingrediens-korpuset (DB∪seed per forespørsel) pluss ingrediensene
 * i oppskrifter som venter på vurdering, så en ny ingrediens får data før oppskriften publiseres. Bruker de samme
 * data-kildene som ingredienssiden (datalån/kildedyr-utvidelser, admin-innlagte bevis, Kassalapp/admin-
 * pris), så oversikten er alltid i samsvar med den enkelte siden. Kun ingredienser med hull returneres,
 * sortert på navn.
 */
export async function computeIngredientGaps(): Promise<IngredientGap[]> {
  const [inputs, ingredients] = await Promise.all([
    loadCoverageInputs(),
    loadGapCatalogueIngredients(),
  ]);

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

/**
 * Hullene som fortsatt er arbeid (ADR 0190): `computeIngredientGaps` uten hull som er avklart som
 * «ikke aktuelt» og godkjent av kontrollen (ADR 0178). Dette er grunnlaget både for admin-oversikten og
 * for om en oppskrift er publiseringsklar.
 */
export async function computeOpenIngredientGaps(): Promise<IngredientGap[]> {
  const [gaps, closedKeys] = await Promise.all([computeIngredientGaps(), loadClosedGapKeys()]);
  return withoutClosedGaps(gaps, closedKeys);
}

/** Ingrediensene vi kan måle dekning for: korpuset (DB∪seed, inkl. oppskrifter til vurdering) ∪ de live admin-opprettede radene. */
async function loadCoverableIngredients(): Promise<Ingredient[]> {
  const [corpus, live] = await Promise.all([loadGapCatalogueIngredients(), getLiveIngredients()]);
  const byId = new Map<string, Ingredient>();
  for (const ingredient of corpus) byId.set(ingredient.id, ingredient);
  if (live.status === "ok") {
    for (const { ingredient } of live.items) byId.set(ingredient.id, ingredient);
  }
  return [...byId.values()];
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
 * LIVE (UUID) ingredienser med EGNE bevisrader i DB bruker `loadLiveIngredientCoverage` – nøyaktig samme
 * utledning som live-detaljsiden (næring/miljø/velferd/pris), så et forslag heller ikke der overlever når
 * dataen finnes. Korpus-ingredienser (uten DB-bevis) bruker den korpus-baserte kjernen.
 *
 * Tar en valgfri ingrediensliste (kalleren har den ofte allerede – korpus ∪ live); utelatt laster vi
 * korpuset og de live radene selv.
 */
export async function computeCoveredDimensionKeys(
  ingredients?: Iterable<Ingredient>,
): Promise<Set<string>> {
  const [inputs, liveCoverage] = await Promise.all([
    loadCoverageInputs(),
    loadLiveIngredientCoverage(),
  ]);
  const list = ingredients ?? (await loadCoverableIngredients());
  const covered = new Set<string>();
  for (const ingredient of list) {
    // Live ingredienser med egne DB-bevis: bruk live-utledningen (matcher live-detaljsiden). Ellers den
    // korpus-baserte kjernen. Slik speiler dekningen ALLTID den siden ingrediensen faktisk vises på.
    const coverage =
      liveCoverage.get(ingredient.id) ?? ingredientDimensionCoverage(ingredient, inputs);
    const missing = new Set(missingGapDimensions(coverage));
    for (const dimension of IngredientGapDimension.options) {
      if (!missing.has(dimension)) covered.add(gapKey(ingredient.id, dimension));
    }
  }
  return covered;
}
