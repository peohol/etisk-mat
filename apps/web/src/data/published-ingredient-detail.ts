// Næringsdetalj for en katalog-ingrediens (ingrediens-detaljsiden). De kildebelagte næringstallene
// og helseskåren beregnes fra Matvaretabellen-korpusets bevis – nøyaktig de samme `health`-bevisene
// (per 100 g) som oppskriftsskåringen bruker. Holdes adskilt fra `published-ingredients.ts` slik at
// skåringskoden bare lastes av server-detaljsiden, ikke av søket/favoritt-laget.

import type { EvidenceItem, Ingredient, Score } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import {
  pipelineEnvironmentEvidenceByIngredientId,
  pipelineWelfareEvidenceByIngredientId,
} from "@etisk-mat/impact";
import { environmentScoreV1, ingredientHealthScore, welfareScoreV1 } from "@etisk-mat/scoring";
import type { SourceLike } from "@etisk-mat/ui";
import type { NutritionEvidenceDetail } from "@/data/live-ingredients";

/** Kildemerker for de kildebelagte miljø-/velferdsdatasettene (provenance, CLAUDE.md). */
const IMPACT_SOURCE_TAGS: Record<string, SourceLike> = {
  "src-poore-nemecek-2018": { id: "src-poore-nemecek-2018", title: "Poore & Nemecek (2018)", approvalStatus: "approved" },
  "src-agribalyse": { id: "src-agribalyse", title: "AGRIBALYSE", approvalStatus: "approved" },
  "src-deduce-deforestation": { id: "src-deduce-deforestation", title: "DeDuCE", approvalStatus: "approved" },
  "src-animalia-kjottets-tilstand": { id: "src-animalia-kjottets-tilstand", title: "Animalia – Kjøttets tilstand", approvalStatus: "approved" },
};

/** Distinkte kildemerker for bevisene en skår FAKTISK brukte (etter `explanation.evidenceIds`). */
function distinctSourceTags(
  evidence: readonly EvidenceItem[],
  usedEvidenceIds: readonly string[],
): SourceLike[] {
  const used = new Set(usedEvidenceIds);
  const seen = new Set<string>();
  const tags: SourceLike[] = [];
  for (const item of evidence) {
    if (!used.has(item.id)) continue;
    const id = item.source.sourceRecordId;
    if (id === undefined || seen.has(id)) continue;
    seen.add(id);
    tags.push(IMPACT_SOURCE_TAGS[id] ?? { id, title: id, approvalStatus: "approved" });
  }
  return tags;
}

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
      .filter((item) => item.value !== undefined && item.valueUnit !== undefined && item.valueBasis === "per_100g")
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

  // Miljø: kildebelagte bevis (klima/areal/biodiversitet m.m.) → environment@1. Samme «kun når bevis
  // faktisk ble brukt»-regel som helse, så vi aldri viser en misvisende gulv-skår.
  let environmentScore: Score | null = null;
  let environmentSources: SourceLike[] = [];
  const environmentEvidence = pipelineEnvironmentEvidenceByIngredientId.get(ingredient.id) ?? [];
  if (environmentEvidence.length > 0) {
    const computed = environmentScoreV1({ ingredient, evidence: [...environmentEvidence] });
    if (computed.explanation.evidenceIds.length > 0) {
      environmentScore = computed;
      environmentSources = distinctSourceTags(environmentEvidence, computed.explanation.evidenceIds);
    }
  }

  // Velferd: bare relevant for animalske ingredienser (welfareScoreV1 returnerer applicable=false ellers),
  // og bare når det faktisk finnes velferdsbevis.
  let welfareScore: Score | null = null;
  let welfareSources: SourceLike[] = [];
  const welfareEvidence = pipelineWelfareEvidenceByIngredientId.get(ingredient.id) ?? [];
  const welfareResult = welfareScoreV1({ ingredient, evidence: [...welfareEvidence] });
  if (welfareResult.applicable && welfareResult.score.explanation.evidenceIds.length > 0) {
    welfareScore = welfareResult.score;
    welfareSources = distinctSourceTags(welfareEvidence, welfareResult.score.explanation.evidenceIds);
  }

  return {
    evidence,
    healthScore,
    environmentScore,
    environmentSources,
    welfareScore,
    welfareSources,
    welfareApplicable: welfareResult.applicable,
  };
}
