// Næringsdetalj for en katalog-ingrediens (ingrediens-detaljsiden). De kildebelagte næringstallene
// og helseskåren beregnes fra Matvaretabellen-korpusets bevis – nøyaktig de samme `health`-bevisene
// (per 100 g) som oppskriftsskåringen bruker. Holdes adskilt fra `published-ingredients.ts` slik at
// skåringskoden bare lastes av server-detaljsiden, ikke av søket/favoritt-laget.

import type { EvidenceItem, Ingredient, Score } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { ingredientHealthScore } from "@etisk-mat/scoring";
import type { SourceLike } from "@etisk-mat/ui";
import type { NutritionEvidenceDetail } from "@/data/live-ingredients";
import { ingredientImpactScores } from "@/data/ingredient-impact";

/** `health`-bevis (per 100 g) per ingrediens-id fra korpuset, for næringstabell + helseskår. */
const healthEvidenceByIngredientId = new Map<string, EvidenceItem[]>();
for (const item of matvaretabellenImport.evidence as EvidenceItem[]) {
  if (item.subjectType !== "ingredient" || item.dimension !== "health" || !item.subjectId) continue;
  const list = healthEvidenceByIngredientId.get(item.subjectId) ?? [];
  list.push(item);
  healthEvidenceByIngredientId.set(item.subjectId, list);
}

/** Visningsrekkefølge: energi → makroer → mikronæring. Speiler live-detaljsiden (ADR 0100). */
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
  // Legacy: vises bare når g_total_sugar mangler (ellers filtrert bort i visningen).
  "g_sugar",
];

/**
 * Fjerner det redundante legacy-sukkeret fra visningen: `g_total_sugar` og `g_sugar` bærer samme
 * verdi (ADR 0100), så når totalt sukker finnes, dropper vi legacy-raden for å unngå duplikat.
 */
function dropRedundantLegacySugar<T extends { valueUnit: string }>(rows: T[]): T[] {
  const hasTotal = rows.some((r) => r.valueUnit === "g_total_sugar");
  return hasTotal ? rows.filter((r) => r.valueUnit !== "g_sugar") : rows;
}

function orderIndex(unit: string): number {
  const index = EVIDENCE_UNIT_ORDER.indexOf(unit);
  return index === -1 ? EVIDENCE_UNIT_ORDER.length : index;
}

export interface PublishedIngredientNutrition {
  /** Per-100g næringsverdier med kilde-påstand og confidence, i visningsrekkefølge. */
  evidence: NutritionEvidenceDetail[];
  /**
   * Helseskår fra de samme bevisene, eller `null` når formelen ikke brukte bevis. Bruker
   * `health@1.2.0` (nutrient profiling) når ingrediensen har utvidet næringsdata, ellers `health@1.1.0`
   * som fallback (ADR 0100). `formulaVersion` på skåren sier hvilken som ble brukt.
   */
  healthScore: Score | null;
  /** Miljøskår fra de kildebelagte miljøbevisene (P&N/AGRIBALYSE/DeDuCE), eller `null` uten bevis. */
  environmentScore: Score | null;
  /** Kildemerker miljøskåren faktisk brukte (tom når ingen skår). */
  environmentSources: SourceLike[];
  /** Dyrevelferdsskår der velferd er relevant (animalsk) og har bevis, ellers `null`. */
  welfareScore: Score | null;
  /** Kildemerker velferdsskåren faktisk brukte (tom når ingen skår). */
  welfareSources: SourceLike[];
  /**
   * Er dyrevelferd RELEVANT for ingrediensen (animalsk)? Skiller «ikke vurdert ennå» (animalsk uten
   * bevis → vis «Ikke vurdert») fra «ikke relevant» (plante → ikke vis velferd i det hele tatt).
   */
  welfareApplicable: boolean;
}

/**
 * Kildebelagt næring + beregnet helseskår for en katalog-ingrediens. Tom næringsliste og `null`
 * skår når ingrediensen ikke har Matvaretabellen-bevis (f.eks. et pipeline-utkast uten korpus-rad).
 */
export function publishedIngredientNutrition(ingredient: Ingredient): PublishedIngredientNutrition {
  const all = healthEvidenceByIngredientId.get(ingredient.id) ?? [];
  const evidence: NutritionEvidenceDetail[] = dropRedundantLegacySugar(
    all
      .filter(
        (item) =>
          item.value !== undefined &&
          item.valueUnit !== undefined &&
          item.valueBasis === "per_100g",
      )
      .map((item) => ({
        valueUnit: item.valueUnit as string,
        value: item.value as number,
        claim: item.claim,
        confidence: item.confidence,
        notes: item.notes ?? null,
      })),
  ).sort((a, b) => orderIndex(a.valueUnit) - orderIndex(b.valueUnit));

  let healthScore: Score | null = null;
  if (all.length > 0) {
    const computed = ingredientHealthScore({ ingredient, evidence: all });
    // Vis kun når formelen faktisk BRUKTE bevis (ellers en misvisende gulv-skår).
    healthScore = computed.explanation.evidenceIds.length > 0 ? computed : null;
  }

  // Miljø/velferd: delt, korpus-uavhengig beregning fra `@etisk-mat/impact` (Fase 5).
  const impact = ingredientImpactScores(ingredient);

  return {
    evidence,
    healthScore,
    ...impact,
  };
}
