// Kildebelagt miljø- og dyrevelferdsskår for EN ingrediens, uavhengig av om den er med i det
// publiserte korpuset (Fase 5). Miljø-/velferdsbevisene ligger i `@etisk-mat/impact`, nøklet på
// ingrediens-id – de er alltid tilgjengelige for en id som finnes i datasettene (P&N/AGRIBALYSE/
// DeDuCE for miljø; Animalia for velferd), enten ingrediensen er en katalog- eller en live-rad.
// Trukket ut hit (fra `published-ingredient-detail.ts`) så både katalog- og live-stien på ingrediens-
// detaljsiden kan dele NØYAKTIG samme beregning.

import {
  preferDbEvidence,
  type EvidenceItem,
  type Ingredient,
  type Score,
} from "@etisk-mat/domain";
import {
  pipelineEnvironmentEvidenceByIngredientId,
  pipelineWelfareEvidenceByIngredientId,
} from "@etisk-mat/impact";
import { environmentScoreV1, hasEnvironmentCoverage, welfareScoreV1 } from "@etisk-mat/scoring";
import type { SourceLike } from "@etisk-mat/ui";
import { loadPipelineReference } from "@/data/published-recipes";

/** Kildemerker for de kildebelagte miljø-/velferdsdatasettene (provenance, CLAUDE.md). */
const IMPACT_SOURCE_TAGS: Record<string, SourceLike> = {
  "src-poore-nemecek-2018": {
    id: "src-poore-nemecek-2018",
    title: "Poore & Nemecek (2018)",
    approvalStatus: "approved",
  },
  "src-agribalyse": { id: "src-agribalyse", title: "AGRIBALYSE", approvalStatus: "approved" },
  "src-deduce-deforestation": {
    id: "src-deduce-deforestation",
    title: "DeDuCE",
    approvalStatus: "approved",
  },
  "src-animalia-kjottets-tilstand": {
    id: "src-animalia-kjottets-tilstand",
    title: "Animalia – Kjøttets tilstand",
    approvalStatus: "approved",
  },
  // Den animalske andelen av en sammensatt vare (#756).
  "src-matvaretabellen": {
    id: "src-matvaretabellen",
    title: "Matvaretabellen",
    approvalStatus: "approved",
  },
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
    const recordId = item.source.sourceRecordId;
    // Kuraterte datasett har `sourceRecordId` (kjent merke i IMPACT_SOURCE_TAGS). Admin-innlagte
    // enter_data-bevis har derimot bare `source.id`/`title` (ennå ingen kilderegister-rad) – fall da
    // tilbake til dem, så provenansen for nettopp den manuelle dataen ikke mistes (jf. recipe-data's
    // kildemapping). Uten dette ville en admin-fylt skår vist seg helt uten kildemerke (Codex P2).
    const key = recordId ?? item.source.id;
    if (seen.has(key)) continue;
    seen.add(key);
    if (recordId !== undefined) {
      tags.push(
        IMPACT_SOURCE_TAGS[recordId] ?? {
          id: recordId,
          // Kildens egen tittel, aldri den tekniske id-en, når kilden ikke har et eget merke over.
          title: item.source.title,
          approvalStatus: "approved",
        },
      );
    } else {
      tags.push({ id: item.source.id, title: item.source.title, approvalStatus: "approved" });
    }
  }
  return tags;
}

export interface IngredientImpactScores {
  /** Miljøskår fra de kildebelagte miljøbevisene (P&N/AGRIBALYSE/DeDuCE), eller `null` uten bevis. */
  environmentScore: Score | null;
  /** Er miljø dekket (`hasEnvironmentCoverage`)? En miljøskår kan bygge på et avskogingsflagg alene (#750). */
  environmentCovered: boolean;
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
 * Admin-innlagte bevis (enter_data, ADR 0113) per ingrediens-id og dimensjon, fra det bundlede
 * pipeline-datasettet. Union-es inn under sammen med de kuraterte impact-datasettene, slik at et manuelt
 * fylt miljø-/velferdshull faktisk teller på ingredienssiden – nøyaktig som i oppskriftsskåringen
 * (`recipe-data.ts`), der admin-bevisene allerede union-es. Uten dette ville et hull admin har fylt
 * fortsatt vises som «Ikke vurdert» på ingredienssiden (inkonsistens mot oppskriftsvisningen).
 */
function adminEvidenceByDimension(
  dimension: "environment" | "welfare",
): Map<string, EvidenceItem[]> {
  const map = new Map<string, EvidenceItem[]>();
  for (const evidence of loadPipelineReference().adminEvidence) {
    if (evidence.subjectType !== "ingredient" || evidence.subjectId === undefined) continue;
    if (evidence.dimension !== dimension) continue;
    const list = map.get(evidence.subjectId) ?? [];
    list.push(evidence);
    map.set(evidence.subjectId, list);
  }
  return map;
}
const adminEnvironmentEvidenceByIngredientId = adminEvidenceByDimension("environment");
const adminWelfareEvidenceByIngredientId = adminEvidenceByDimension("welfare");

/**
 * Ren kjerne: regn ut miljø-/velferdsskår fra EKSPLISITT oppgitte bevis-arrayer. Skåren vises kun når
 * formelen faktisk BRUKTE bevis (ellers en misvisende gulv-skår). Velferd er bare relevant for animalske
 * ingredienser (`welfareScoreV1` returnerer `applicable: false` ellers). Ingen database/nettverk.
 */
export function impactScoresFromEvidence(
  ingredient: Ingredient,
  environmentEvidence: readonly EvidenceItem[],
  welfareEvidence: readonly EvidenceItem[],
): IngredientImpactScores {
  let environmentScore: Score | null = null;
  let environmentSources: SourceLike[] = [];
  if (environmentEvidence.length > 0) {
    const computed = environmentScoreV1({ ingredient, evidence: [...environmentEvidence] });
    if (computed.explanation.evidenceIds.length > 0) {
      environmentScore = computed;
      environmentSources = distinctImpactSourceTags(
        environmentEvidence,
        computed.explanation.evidenceIds,
      );
    }
  }

  let welfareScore: Score | null = null;
  let welfareSources: SourceLike[] = [];
  const welfareResult = welfareScoreV1({ ingredient, evidence: [...welfareEvidence] });
  if (welfareResult.applicable && welfareResult.score.explanation.evidenceIds.length > 0) {
    welfareScore = welfareResult.score;
    welfareSources = distinctImpactSourceTags(
      welfareEvidence,
      welfareResult.score.explanation.evidenceIds,
    );
  }

  return {
    environmentScore,
    environmentCovered: hasEnvironmentCoverage([...environmentEvidence], ingredient.id),
    environmentSources,
    welfareScore,
    welfareSources,
    welfareApplicable: welfareResult.applicable,
  };
}

/**
 * Bevisene skårene bygger på: impact-datasettene og committede admin-bevis, med miljøbevisene fra
 * databasen foran per måltall (`preferDbEvidence`), som i oppskriftene og pipelinen (#764).
 */
export function ingredientImpactEvidence(
  ingredientId: string,
  welfareEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>,
  liveAdminEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>,
): { environment: EvidenceItem[]; welfare: EvidenceItem[] } {
  const live = liveAdminEvidenceByIngredientId.get(ingredientId) ?? [];
  return {
    environment: preferDbEvidence(
      [
        ...(pipelineEnvironmentEvidenceByIngredientId.get(ingredientId) ?? []),
        ...(adminEnvironmentEvidenceByIngredientId.get(ingredientId) ?? []),
      ],
      live.filter((ev) => ev.dimension === "environment"),
    ),
    welfare: [
      ...(welfareEvidenceByIngredientId.get(ingredientId) ?? []),
      ...(adminWelfareEvidenceByIngredientId.get(ingredientId) ?? []),
      ...live.filter((ev) => ev.dimension === "welfare"),
    ],
  };
}

/**
 * Miljø- og velferdsskår for en ingrediens, beregnet fra de kildebelagte `@etisk-mat/impact`-
 * datasettene UNION admin-innlagte bevis (enter_data), nøklet på `ingredient.id`. Returnerer `null`-skår
 * (og tomme kildelister) når ingrediensens id ikke finnes i datasettene, eller når formelen ikke faktisk
 * brukte bevis. Uavhengig av korpus-medlemskap.
 */
export function ingredientImpactScores(
  ingredient: Ingredient,
  // Velferdsbevis-kart (DB∪seed, ADR 0131-speil). Default = det statiske seed-kartet, så statiske
  // stier og tester er upåvirket; ingredienssiden sender inn DB∪seed per forespørsel så et admin-
  // innlagt kildedyr faktisk slår ut i velferdsskåren. Miljøbevisene er ikke kildedyr-styrt og holdes
  // på det statiske kartet.
  welfareEvidenceByIngredientId: ReadonlyMap<
    string,
    EvidenceItem[]
  > = pipelineWelfareEvidenceByIngredientId,
  // LIVE admin-godkjente bevis (ADR 0113/0147), lest fra Supabase per forespørsel. Union-es inn ved
  // siden av de committede admin-bevisene, så en godkjenning i admin-flaten slår ut UMIDDELBART (uten
  // deploy). Default tomt kart – statiske stier/tester upåvirket. Filtreres per dimensjon her.
  liveAdminEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]> = EMPTY_EVIDENCE_MAP,
): IngredientImpactScores {
  const evidence = ingredientImpactEvidence(
    ingredient.id,
    welfareEvidenceByIngredientId,
    liveAdminEvidenceByIngredientId,
  );
  return impactScoresFromEvidence(ingredient, evidence.environment, evidence.welfare);
}

/** Delt tomt kart, så default-argumentet ikke lager et nytt objekt per kall. */
const EMPTY_EVIDENCE_MAP: ReadonlyMap<string, EvidenceItem[]> = new Map();
