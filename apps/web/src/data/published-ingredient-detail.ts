// Næringsdetalj for en katalog-ingrediens (ingrediens-detaljsiden). De kildebelagte næringstallene
// og helseskåren beregnes fra Matvaretabellen-korpusets bevis – nøyaktig de samme `health`-bevisene
// (per 100 g) som oppskriftsskåringen bruker. Holdes adskilt fra `published-ingredients.ts` slik at
// skåringskoden bare lastes av server-detaljsiden, ikke av søket/favoritt-laget.

import type { EvidenceItem, Ingredient, Score } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { healthScoreV1 } from "@etisk-mat/scoring";
import type { NutritionEvidenceDetail } from "@/data/live-ingredients";

/** `health`-bevis (per 100 g) per ingrediens-id fra korpuset, for næringstabell + helseskår. */
const healthEvidenceByIngredientId = new Map<string, EvidenceItem[]>();
for (const item of matvaretabellenImport.evidence as EvidenceItem[]) {
  if (item.subjectType !== "ingredient" || item.dimension !== "health" || !item.subjectId) continue;
  const list = healthEvidenceByIngredientId.get(item.subjectId) ?? [];
  list.push(item);
  healthEvidenceByIngredientId.set(item.subjectId, list);
}

/** Visningsrekkefølge for næringsstoffene (energi først, så makroer) – speiler live-detaljsiden. */
const EVIDENCE_UNIT_ORDER = [
  "kcal",
  "kJ",
  "g_protein",
  "g_fat",
  "g_saturated_fat",
  "g_carbohydrate",
  "g_sugar",
  "g_fiber",
  "g_salt",
];

function orderIndex(unit: string): number {
  const index = EVIDENCE_UNIT_ORDER.indexOf(unit);
  return index === -1 ? EVIDENCE_UNIT_ORDER.length : index;
}

export interface PublishedIngredientNutrition {
  /** Per-100g næringsverdier med kilde-påstand og confidence, i visningsrekkefølge. */
  evidence: NutritionEvidenceDetail[];
  /** Helseskår (`health@1.1.0`) fra de samme bevisene, eller `null` når formelen ikke brukte bevis. */
  healthScore: Score | null;
}

/**
 * Kildebelagt næring + beregnet helseskår for en katalog-ingrediens. Tom næringsliste og `null`
 * skår når ingrediensen ikke har Matvaretabellen-bevis (f.eks. et pipeline-utkast uten korpus-rad).
 */
export function publishedIngredientNutrition(ingredient: Ingredient): PublishedIngredientNutrition {
  const all = healthEvidenceByIngredientId.get(ingredient.id) ?? [];
  const evidence: NutritionEvidenceDetail[] = all
    .filter((item) => item.value !== undefined && item.valueUnit !== undefined && item.valueBasis === "per_100g")
    .map((item) => ({
      valueUnit: item.valueUnit as string,
      value: item.value as number,
      claim: item.claim,
      confidence: item.confidence,
      notes: item.notes ?? null,
    }))
    .sort((a, b) => orderIndex(a.valueUnit) - orderIndex(b.valueUnit));

  let healthScore: Score | null = null;
  if (all.length > 0) {
    const computed = healthScoreV1({ ingredient, evidence: all });
    // Vis kun når formelen faktisk BRUKTE bevis (ellers en misvisende gulv-skår).
    healthScore = computed.explanation.evidenceIds.length > 0 ? computed : null;
  }
  return { evidence, healthScore };
}
