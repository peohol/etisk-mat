// Kildedyr-styrt dyrevelferd i web-laget (ADR 0136 / ADR 0131-speil). Bygger et per-ingrediens
// velferdsbevis-kart fra en liste kildedyr-klassifiseringer, og tilbyr DB∪seed-union-hjelpere som
// oppskrifts- og ingredienssidene deler. Velferdstallene er deterministiske (prinsipp 9); kildedyret
// velger kun HVILKEN rubrikk som gjelder.
//
// To kilder til klassifiseringene (ADR 0131): det kuraterte KODE-seedet (`INGREDIENT_WELFARE_SOURCES`)
// er seed/fallback, og admin kan legge inn/endre klassifiseringer i DATABASEN. «DB vinner, seed som
// fallback» løses ved å union-e listene (`unionWelfareSources`) FØR kartet bygges. Selve DB-hentingen
// (async, service-role) bor i det server-only laget `@/lib/supabase/ingredient-welfare-source`; denne
// modulen er ren (ingen henting) og deles trygt av statiske (seed) og per-forespørsel (DB∪seed) stier.
// Speiler datalån-modulen `@/data/ingredient-data-borrow` NØYAKTIG.

import type { EvidenceItem, IngredientWelfareSource } from "@etisk-mat/domain";
import { unionIngredientWelfareSources } from "@etisk-mat/domain";
import {
  INGREDIENT_WELFARE_SOURCES,
  pipelineWelfareEvidenceByIngredientId,
  welfareEvidenceForSource,
} from "@etisk-mat/impact";

/**
 * Et utvidet sett kildedyr-klassifiseringer: det avledede velferdsbevis-kartet + en innholdssignatur.
 * Bygges fra en hvilken som helst liste klassifiseringer (seed alene, eller DB∪seed), så samme
 * deterministiske avledning gjelder uansett kilde.
 */
export interface WelfareEvidenceExpansion {
  /**
   * Stabil, INNHOLDSBASERT signatur av klassifiseringene utvidelsen bygger på (uavhengig av objekt-
   * identitet). Brukes til rute-trygg memoisering av nedstrøms tunge beregninger (oppskriftsskåring):
   * `react`-cache dedup-er kun innen en RSC-render, ikke i route handlers, så objekt-identitet er
   * upålitelig der. Kun feltene som påvirker bevisene (ingrediens + kildedyr); `rationale`/
   * `provenanceRunId` utelates (påvirker ikke velferdsbevisene).
   */
  signature: string;
  /** Velferdsbevis (wq_*) per `ing-mvt-*`-ingrediens-id, avledet via `buildPipelineWelfareEvidence`. */
  welfareEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>;
}

/** Innholdssignatur: kun feltene som påvirker velferdsbevisene (ingrediens + kildedyr), sortert. */
function welfareSignature(sources: readonly IngredientWelfareSource[]): string {
  return sources
    .map((s) => `${s.ingredientId}|${s.sourceAnimal}`)
    .sort()
    .join(";");
}

/**
 * Bygger velferdsbevis-kartet fra en liste kildedyr-klassifiseringer for WEB-laget. I motsetning til
 * impactens `buildPipelineWelfareEvidence` (som bevisst er begrenset til `ing-mvt-*` – fil-pipelinens
 * korpus) emitterer denne bevis for ALLE klassifiserte id-er, inkludert publiserte UTKAST-ingredienser
 * (f.eks. `ing-kjernemelk`, kategori meieri, brukt i bananbrød). Uten dette ville en admin-klassifisert
 * utkast-ingrediens forblitt «Ikke vurdert» selv om DB-raden er lagret (Codex P2). Bevisene er fortsatt
 * deterministiske (prinsipp 9): kildedyret velger kun rubrikk. Skåren vises uansett kun for animalske
 * kategorier (`welfareScoreV1` gater på kategori), så en utilsiktet klassifisering av en plante-ingrediens
 * gir ingen velferdsskår.
 */
function buildWebWelfareEvidence(
  sources: readonly IngredientWelfareSource[],
): Map<string, EvidenceItem[]> {
  const map = new Map<string, EvidenceItem[]>();
  for (const src of sources) {
    map.set(src.ingredientId, welfareEvidenceForSource(src.ingredientId, src.sourceAnimal));
  }
  return map;
}

/**
 * Utvider en liste kildedyr-klassifiseringer til en {@link WelfareEvidenceExpansion}. Ren funksjon –
 * tar klassifiseringene inn, henter ingenting. Brukes på DB∪seed-stien (per forespørsel); emitterer
 * bevis for både korpus- og utkast-ingredienser.
 */
export function expandWelfareSources(
  sources: readonly IngredientWelfareSource[],
): WelfareEvidenceExpansion {
  return {
    signature: welfareSignature(sources),
    welfareEvidenceByIngredientId: buildWebWelfareEvidence(sources),
  };
}

/**
 * Union-er kode-seedede klassifiseringer med DB-klassifiseringer (DB vinner per ingrediens, ADR 0131).
 * Tynn alias rundt den delte domene-kjernen {@link unionIngredientWelfareSources}, så web og worker
 * bruker samme logikk.
 */
export const unionWelfareSources = unionIngredientWelfareSources;

/**
 * Seed-/fallback-utvidelsen fra kode-seedet. Brukes som standard der ingen per-forespørsel-utvidelse
 * (DB∪seed) er tilgjengelig (statiske stier, tester), og som fallback når Supabase ikke er konfigurert.
 * Gjenbruker det allerede byggede modul-nivå-kartet (`pipelineWelfareEvidenceByIngredientId`) for
 * referanse-likhet på den raske stien, så oppførselen er IDENTISK når DB er tom.
 */
export const SEED_WELFARE_EXPANSION: WelfareEvidenceExpansion = {
  signature: welfareSignature(INGREDIENT_WELFARE_SOURCES),
  welfareEvidenceByIngredientId: pipelineWelfareEvidenceByIngredientId,
};
