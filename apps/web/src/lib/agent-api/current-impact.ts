import "server-only";
import {
  IMPACT_UNAVAILABLE,
  type DataUnavailable,
  type IngredientCurrentImpact,
} from "@etisk-mat/agent-api";
import { INGREDIENT_WELFARE_SOURCES } from "@etisk-mat/impact";
import { scoredDbAdminEvidenceByIngredientId } from "@/data/admin-evidence-expansion";
import { ingredientIdentity } from "@/data/ingredient-id-bridge";
import { ingredientImpactEvidence } from "@/data/ingredient-impact";
import { unionWelfareSources } from "@/data/ingredient-welfare-source";
import { loadIngredientAdminEvidenceStrict } from "@/lib/supabase/ingredient-admin-evidence";
import {
  loadIngredientWelfareSourcesStrict,
  welfareExpansionFrom,
} from "@/lib/supabase/ingredient-welfare-source";

/**
 * Klima- og dyrevelferdstallene ingredienssiden og hull-oversikten bruker for ingrediensen nå, også de
 * som er fylt gjennom agentkøen. Kan databasen ikke leses, svares `unavailable`, så kontrolløren ikke tar
 * en lesefeil for en manglende fylling (samme prinsipp som `currentNutritionFor`).
 */
export async function currentImpactFor(ingredient: {
  id: string;
  slug: string;
}): Promise<IngredientCurrentImpact | DataUnavailable> {
  const [adminEvidence, welfareSources] = await Promise.all([
    loadIngredientAdminEvidenceStrict(),
    loadIngredientWelfareSourcesStrict(),
  ]);
  if (adminEvidence === null || welfareSources === null) return IMPACT_UNAVAILABLE;
  const ingredientId = ingredientIdentity.canonicalIdForRow(ingredient);
  // Rubrikktallene sier ikke hvorfor kildedyret ble valgt; kontrolløren trenger begrunnelsen.
  const source = unionWelfareSources(INGREDIENT_WELFARE_SOURCES, welfareSources).find(
    (entry) => entry.ingredientId === ingredientId,
  );
  return {
    ...ingredientImpactEvidence(
      ingredientId,
      welfareExpansionFrom(welfareSources).welfareEvidenceByIngredientId,
      scoredDbAdminEvidenceByIngredientId(adminEvidence),
    ),
    ...(source
      ? { welfareSource: { sourceAnimal: source.sourceAnimal, rationale: source.rationale } }
      : {}),
  };
}
