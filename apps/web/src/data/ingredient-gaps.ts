import "server-only";
import type { IngredientCategory, IngredientGapDimension } from "@etisk-mat/domain";
import { loadActiveBorrowExpansion } from "@/lib/supabase/ingredient-data-borrow";
import { loadActiveWelfareExpansion } from "@/lib/supabase/ingredient-welfare-source";
import { loadActiveAdminEvidenceByIngredientId } from "@/lib/supabase/ingredient-admin-evidence";
import { loadPublishedIngredients } from "@/data/published-ingredients";
import { publishedIngredientNutrition } from "@/data/published-ingredient-detail";
import { ingredientImpactScores } from "@/data/ingredient-impact";
import { ingredientPriceView } from "@/data/ingredient-price";
import { missingGapDimensions } from "@/data/ingredient-gaps-core";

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
 * Beregner hull for HELE det publiserte ingrediens-korpuset (DB∪seed per forespørsel). Bruker de samme
 * data-kildene som ingredienssiden (datalån/kildedyr-utvidelser, admin-innlagte bevis, Kassalapp/admin-
 * pris), så oversikten er alltid i samsvar med den enkelte siden. Kun ingredienser med hull returneres,
 * sortert på navn.
 */
export async function computeIngredientGaps(): Promise<IngredientGap[]> {
  const [borrowExpansion, welfareExpansion, adminEvidence, ingredients] = await Promise.all([
    loadActiveBorrowExpansion(),
    loadActiveWelfareExpansion(),
    loadActiveAdminEvidenceByIngredientId(),
    loadPublishedIngredients(),
  ]);
  const welfareEvidence = welfareExpansion.welfareEvidenceByIngredientId;

  const gaps: IngredientGap[] = [];
  for (const ingredient of ingredients) {
    const nutrition = publishedIngredientNutrition(ingredient, borrowExpansion, welfareEvidence);
    const impact = ingredientImpactScores(ingredient, welfareEvidence, adminEvidence);
    const price = ingredientPriceView(ingredient.id, adminEvidence.get(ingredient.id) ?? []);
    const missing = missingGapDimensions({
      hasNutrition: nutrition.evidence.length > 0,
      hasEnvironment: impact.environmentScore !== null,
      welfareApplicable: impact.welfareApplicable,
      hasWelfare: impact.welfareScore !== null,
      hasPrice: price !== null,
    });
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
