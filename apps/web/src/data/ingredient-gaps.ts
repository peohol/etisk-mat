import "server-only";
import type {
  EvidenceItem,
  Ingredient,
  IngredientCategory,
  IngredientGapDimension,
} from "@etisk-mat/domain";
import { loadActiveBorrowExpansion } from "@/lib/supabase/ingredient-data-borrow";
import { loadActiveWelfareExpansion } from "@/lib/supabase/ingredient-welfare-source";
import { loadActiveAdminEvidenceByIngredientId } from "@/lib/supabase/ingredient-admin-evidence";
import { loadGapCatalogueIngredients, type CatalogueBasis } from "@/data/published-ingredients";
import { publishedIngredientNutrition } from "@/data/published-ingredient-detail";
import { ingredientImpactScores } from "@/data/ingredient-impact";
import { ingredientPriceView } from "@/data/ingredient-price";
import type { PriceExpansion } from "@etisk-mat/public-data";
import { loadActivePriceExpansion } from "@/lib/supabase/ingredient-price-snapshot";
import type { BorrowExpansion } from "@/data/ingredient-data-borrow";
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
 * de live admin-innlagte bevisene. Lastes én gang per beregning.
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
 * ingredienssidens kort (datalån/kildedyr-utvidelser, admin-innlagte bevis, Kassalapp/admin-pris).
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
    hasEnvironment: impact.environmentCovered,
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
export async function computeIngredientGaps(basis?: CatalogueBasis): Promise<IngredientGap[]> {
  return (await measureIngredientGaps(basis)).gaps;
}

/** Hullene sammen med ingrediensene de er målt for: en ingrediens som ikke er målt, er ikke dekket. */
export async function measureIngredientGaps(basis?: CatalogueBasis): Promise<{
  measuredIds: ReadonlySet<string>;
  gaps: IngredientGap[];
}> {
  const [inputs, ingredients] = await Promise.all([
    loadCoverageInputs(),
    loadGapCatalogueIngredients(basis),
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
  return {
    measuredIds: new Set(ingredients.map((ingredient) => ingredient.id)),
    gaps: gaps.sort((a, b) => a.name.localeCompare(b.name, "nb")),
  };
}

/**
 * Hullene som fortsatt er arbeid (ADR 0190): `computeIngredientGaps` uten hull som er avklart som
 * «ikke aktuelt» og godkjent av kontrollen (ADR 0178). Dette er grunnlaget både for admin-oversikten og
 * for om en oppskrift er publiseringsklar.
 */
export async function loadIngredientGapState(): Promise<IngredientGapState> {
  const [all, closedKeys] = await Promise.all([computeIngredientGaps(), loadClosedGapKeys()]);
  return { all, closedKeys, open: withoutClosedGaps(all, closedKeys) };
}

export interface IngredientGapState {
  /** Alle datahull, også de avklarte. */
  all: readonly IngredientGap[];
  /** Hullene som er godkjent som «ikke aktuelt», som `gapDimensionKey`. */
  closedKeys: ReadonlySet<string>;
  /** Hullene som fortsatt er arbeid. En avklart saus kan likevel være åpen i én oppskrift (#938). */
  open: readonly IngredientGap[];
}
