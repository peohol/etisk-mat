// Næringsdetalj for en katalog-ingrediens (ingrediens-detaljsiden). De kildebelagte næringstallene
// og helseskåren beregnes fra Matvaretabellen-korpusets bevis – nøyaktig de samme `health`-bevisene
// (per 100 g) som oppskriftsskåringen bruker. Holdes adskilt fra `published-ingredients.ts` slik at
// skåringskoden bare lastes av server-detaljsiden, ikke av søket/favoritt-laget.

import type { EvidenceItem, Ingredient, Score } from "@etisk-mat/domain";
import {
  matvaretabellenImport,
  MATVARETABELLEN_SOURCE_RECORD_ID,
  MATVARETABELLEN_TITLE,
} from "@etisk-mat/matvaretabellen";
import { ingredientHealthScore } from "@etisk-mat/scoring";
import type { SourceLike } from "@etisk-mat/ui";
import type { NutritionEvidenceDetail } from "@/data/live-ingredients";
import { ingredientImpactScores } from "@/data/ingredient-impact";
import {
  SEED_BORROW_EXPANSION,
  type BorrowExpansion,
  type IngredientDataBorrowInfo,
} from "@/data/ingredient-data-borrow";
import { SEED_WELFARE_EXPANSION } from "@/data/ingredient-welfare-source";
import { loadPipelineReference } from "@/data/published-recipes";

/** `health`-bevis (per 100 g) per ingrediens-id fra korpuset, for næringstabell + helseskår. */
const healthEvidenceByIngredientId = new Map<string, EvidenceItem[]>();
for (const item of matvaretabellenImport.evidence as EvidenceItem[]) {
  if (item.subjectType !== "ingredient" || item.dimension !== "health" || !item.subjectId) continue;
  const list = healthEvidenceByIngredientId.get(item.subjectId) ?? [];
  list.push(item);
  healthEvidenceByIngredientId.set(item.subjectId, list);
}

/**
 * Admin-innlagte næringsbevis (enter_data, ADR 0113; dimension `health`) per ingrediens-id, fra det
 * bundlede pipeline-datasettet. Union-es inn under sammen med korpus-bevisene, slik at et manuelt fylt
 * næringshull faktisk teller på ingredienssiden – samme union-mønster som miljø/velferd
 * (`ingredient-impact.ts`) og pris (`ingredient-price.ts`), og som oppskriftsskåringen
 * (`recipe-data.ts`) allerede bruker.
 */
const adminHealthEvidenceByIngredientId = (() => {
  const map = new Map<string, EvidenceItem[]>();
  for (const ev of loadPipelineReference().adminEvidence) {
    if (ev.subjectType !== "ingredient" || ev.subjectId === undefined) continue;
    if (ev.dimension !== "health") continue;
    const list = map.get(ev.subjectId) ?? [];
    list.push(ev);
    map.set(ev.subjectId, list);
  }
  return map;
})();

/** Delt tomt kart for live admin-bevis-default (unngår nytt objekt per kall). */
const EMPTY_ADMIN_EVIDENCE_MAP: ReadonlyMap<string, EvidenceItem[]> = new Map();

/** Matvaretabellen-kildemerket (standardkilden for næringstall). */
const MATVARETABELLEN_TAG: SourceLike = {
  id: MATVARETABELLEN_SOURCE_RECORD_ID,
  title: MATVARETABELLEN_TITLE,
  approvalStatus: "approved",
};

/**
 * Distinkte kildemerker for næringsradene som FAKTISK vises. Korpus-bevis bærer
 * `sourceRecordId = src-matvaretabellen` (→ Matvaretabellen-merket); admin-innlagte enter_data-bevis
 * har bare `source.id`/`title` (ennå ingen kilderegister-rad) – bevar dem, så en manuelt fylt rad
 * ikke feilattribueres til Matvaretabellen (samme mønster som `distinctImpactSourceTags`).
 */
/**
 * Deduper næringsbevis per næringsstoff (`valueUnit` + `valueBasis`), og BEVARER rekkefølgen. Ved
 * overlapp vinner det FØRSTE beviset – kallerne legger korpus-bevisene først, så Matvaretabellen
 * (måltall) vinner over admin-innlagte verdier (som bare skal fylle hull). Uten dette ville et
 * overlappende næringsstoff gitt en duplikat rad i næringstabellen OG dobbelttelling i helseskåren.
 * Ikke-tall-bevis (uten `value`/`valueUnit`) beholdes alltid.
 */
export function dedupeNutrientEvidence(items: readonly EvidenceItem[]): EvidenceItem[] {
  const seen = new Set<string>();
  const result: EvidenceItem[] = [];
  for (const item of items) {
    if (item.value === undefined || item.valueUnit === undefined) {
      result.push(item);
      continue;
    }
    const key = `${nutrientKeyUnit(item.valueUnit)}::${item.valueBasis ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

/**
 * Normaliserer enheten i dedup-nøkkelen så legacy- og kanonisk SUKKER (`g_sugar` / `g_total_sugar`,
 * ADR 0100) regnes som SAMME næringsstoff. Uten dette kunne en admin-innlagt `g_total_sugar` overleve
 * ved siden av et korpus-`g_sugar` (og omvendt) og dermed skygge for / erstatte korpusverdien i både
 * tabell og skår – i strid med «admin fyller bare hull». Korpuset sender `g_total_sugar` FØR `g_sugar`
 * (nutrientMapping), så «behold første» beholder den kanoniske korpusverdien.
 */
function nutrientKeyUnit(valueUnit: string): string {
  return valueUnit === "g_sugar" || valueUnit === "g_total_sugar" ? "sugar" : valueUnit;
}

export function distinctNutritionSourceTags(items: readonly EvidenceItem[]): SourceLike[] {
  const seen = new Set<string>();
  const tags: SourceLike[] = [];
  for (const item of items) {
    const recordId = item.source.sourceRecordId;
    const key = recordId ?? item.source.id;
    if (seen.has(key)) continue;
    seen.add(key);
    if (recordId === MATVARETABELLEN_SOURCE_RECORD_ID) {
      tags.push(MATVARETABELLEN_TAG);
    } else if (recordId !== undefined) {
      tags.push({ id: recordId, title: recordId, approvalStatus: "approved" });
    } else {
      tags.push({ id: item.source.id, title: item.source.title, approvalStatus: "approved" });
    }
  }
  return tags;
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
  /** Distinkte kildemerker for næringsradene som vises (Matvaretabellen og/eller admin-innlagt). */
  nutritionSources: SourceLike[];
  /** Distinkte kildemerker for bevisene helseskåren FAKTISK brukte (tom når ingen skår). */
  healthScoreSources: SourceLike[];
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
  /**
   * Deklarativt datalån (ADR 0130): satt når ingrediensen mangler egen næring/tetthet og låner fra en
   * annen korpus-ingrediens. Ingredienssiden viser en «lånt fra X →»-forklaring med lenke. `null` ellers.
   */
  borrow: IngredientDataBorrowInfo | null;
}

/**
 * Kildebelagt næring + beregnet helseskår for en katalog-ingrediens. Tom næringsliste og `null`
 * skår når ingrediensen ikke har Matvaretabellen-bevis (f.eks. et pipeline-utkast uten korpus-rad).
 */
export function publishedIngredientNutrition(
  ingredient: Ingredient,
  // Den aktive datalån-utvidelsen (DB∪seed). Default = seed/fallback, så statiske stier og tester
  // er upåvirket; ingredienssiden sender inn DB∪seed per forespørsel så admin-innlagte lån slår ut.
  borrowExpansion: BorrowExpansion = SEED_BORROW_EXPANSION,
  // Velferdsbevis-kart (DB∪seed, ADR 0131-speil). Default = seed; ingredienssiden sender inn DB∪seed
  // per forespørsel så et admin-innlagt kildedyr slår ut i velferdsskåren.
  welfareEvidenceByIngredientId: ReadonlyMap<
    string,
    EvidenceItem[]
  > = SEED_WELFARE_EXPANSION.welfareEvidenceByIngredientId,
  // LIVE admin-godkjente bevis (ADR 0113/0147), lest per forespørsel. Union-es inn i miljø-/velferds-
  // beregningen så en godkjenning slår ut umiddelbart. Default tomt kart – statiske stier upåvirket.
  liveAdminEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]> = EMPTY_ADMIN_EVIDENCE_MAP,
): PublishedIngredientNutrition {
  // Union korpus-bevis med admin-innlagte næringsbevis (enter_data), så et manuelt fylt hull teller
  // i BÅDE næringstabellen og helseskåren – konsistent med oppskriftsskåringen. Korpus FØRST, så
  // dedup-en under lar Matvaretabellen vinne over admin ved overlapp på samme næringsstoff.
  const all = dedupeNutrientEvidence([
    ...(healthEvidenceByIngredientId.get(ingredient.id) ?? []),
    ...(adminHealthEvidenceByIngredientId.get(ingredient.id) ?? []),
    // Deklarativt datalån (ADR 0130): lånt næring for ingredienser uten egen (korpus FØRST, så lån
    // bare fyller hull). Bevisene bærer utlånerens kilde med lavere confidence + «lånt»-merking.
    ...(borrowExpansion.borrowedHealthEvidenceByIngredientId.get(ingredient.id) ?? []),
  ]);
  const filtered = all.filter(
    (item) =>
      item.value !== undefined && item.valueUnit !== undefined && item.valueBasis === "per_100g",
  );
  const evidence: NutritionEvidenceDetail[] = dropRedundantLegacySugar(
    filtered.map((item) => ({
      valueUnit: item.valueUnit as string,
      value: item.value as number,
      claim: item.claim,
      confidence: item.confidence,
      notes: item.notes ?? null,
    })),
  ).sort((a, b) => orderIndex(a.valueUnit) - orderIndex(b.valueUnit));
  const nutritionSources = distinctNutritionSourceTags(filtered);

  let healthScore: Score | null = null;
  let healthScoreSources: SourceLike[] = [];
  if (all.length > 0) {
    const computed = ingredientHealthScore({ ingredient, evidence: all });
    // Vis kun når formelen faktisk BRUKTE bevis (ellers en misvisende gulv-skår).
    if (computed.explanation.evidenceIds.length > 0) {
      healthScore = computed;
      // Kildemerker for de bevisene skåren FAKTISK brukte, så en admin-fylt helseskår ikke
      // feilattribueres til Matvaretabellen (samme behandling som næringstabellen).
      const usedIds = new Set(computed.explanation.evidenceIds);
      healthScoreSources = distinctNutritionSourceTags(all.filter((item) => usedIds.has(item.id)));
    }
  }

  // Miljø/velferd: delt, korpus-uavhengig beregning fra `@etisk-mat/impact` (Fase 5). Velferd følger
  // det per-forespørsel-DB∪seed-kildedyret (ADR 0131-speil) når ingredienssiden sender det inn.
  const impact = ingredientImpactScores(
    ingredient,
    welfareEvidenceByIngredientId,
    liveAdminEvidenceByIngredientId,
  );

  // Datalån (ADR 0130): «lånt fra X»-info når næring og/eller tetthet faktisk ble lånt for ingrediensen.
  const borrow: IngredientDataBorrowInfo | null = borrowExpansion.borrowInfoFor(ingredient.id);

  return {
    evidence,
    nutritionSources,
    healthScore,
    healthScoreSources,
    ...impact,
    borrow,
  };
}
