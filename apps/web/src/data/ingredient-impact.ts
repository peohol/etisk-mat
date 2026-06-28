// Kildebelagt miljø- og dyrevelferdsskår for EN ingrediens, uavhengig av om den er med i det
// publiserte korpuset (Fase 5). Miljø-/velferdsbevisene ligger i `@etisk-mat/impact`, nøklet på
// ingrediens-id – de er alltid tilgjengelige for en id som finnes i datasettene (P&N/AGRIBALYSE/
// DeDuCE for miljø; Animalia for velferd), enten ingrediensen er en katalog- eller en live-rad.
// Trukket ut hit (fra `published-ingredient-detail.ts`) så både katalog- og live-stien på ingrediens-
// detaljsiden kan dele NØYAKTIG samme beregning.

import type { EvidenceItem, Ingredient, Score } from "@etisk-mat/domain";
import {
  pipelineEnvironmentEvidenceByIngredientId,
  pipelineWelfareEvidenceByIngredientId,
} from "@etisk-mat/impact";
import { environmentScoreV1, welfareScoreV1 } from "@etisk-mat/scoring";
import type { SourceLike } from "@etisk-mat/ui";

/** Kildemerker for de kildebelagte miljø-/velferdsdatasettene (provenance, CLAUDE.md). */
const IMPACT_SOURCE_TAGS: Record<string, SourceLike> = {
  "src-poore-nemecek-2018": { id: "src-poore-nemecek-2018", title: "Poore & Nemecek (2018)", approvalStatus: "approved" },
  "src-agribalyse": { id: "src-agribalyse", title: "AGRIBALYSE", approvalStatus: "approved" },
  "src-deduce-deforestation": { id: "src-deduce-deforestation", title: "DeDuCE", approvalStatus: "approved" },
  "src-animalia-kjottets-tilstand": { id: "src-animalia-kjottets-tilstand", title: "Animalia – Kjøttets tilstand", approvalStatus: "approved" },
};

/** Distinkte kildemerker for bevisene en skår FAKTISK brukte (etter `explanation.evidenceIds`). */
export function distinctImpactSourceTags(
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

export interface IngredientImpactScores {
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
 * Miljø- og velferdsskår for en ingrediens, beregnet fra de kildebelagte `@etisk-mat/impact`-
 * datasettene nøklet på `ingredient.id`. Ren funksjon – ingen database/nettverk. Returnerer `null`-skår
 * (og tomme kildelister) når ingrediensens id ikke finnes i datasettene, eller når formelen ikke faktisk
 * brukte bevis (så vi aldri viser en misvisende gulv-skår). Uavhengig av korpus-medlemskap.
 */
export function ingredientImpactScores(ingredient: Ingredient): IngredientImpactScores {
  // Miljø: kildebelagte bevis (klima/areal/biodiversitet m.m.) → environment@1. Kun når bevis faktisk
  // ble brukt, samme regel som helse.
  let environmentScore: Score | null = null;
  let environmentSources: SourceLike[] = [];
  const environmentEvidence = pipelineEnvironmentEvidenceByIngredientId.get(ingredient.id) ?? [];
  if (environmentEvidence.length > 0) {
    const computed = environmentScoreV1({ ingredient, evidence: [...environmentEvidence] });
    if (computed.explanation.evidenceIds.length > 0) {
      environmentScore = computed;
      environmentSources = distinctImpactSourceTags(environmentEvidence, computed.explanation.evidenceIds);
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
    welfareSources = distinctImpactSourceTags(welfareEvidence, welfareResult.score.explanation.evidenceIds);
  }

  return {
    environmentScore,
    environmentSources,
    welfareScore,
    welfareSources,
    welfareApplicable: welfareResult.applicable,
  };
}
