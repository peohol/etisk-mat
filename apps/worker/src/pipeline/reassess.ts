import { FORMULA_VERSIONS } from "@etisk-mat/scoring";
import type { Score } from "@etisk-mat/domain";

/**
 * Oppdateringsagenten (ADR 0068): den RENE delen.
 *
 * Statusmaskinen tillater `published → evidence_gathered` nettopp for at en publisert oppskrift kan
 * RE-vurderes når grunnlaget endrer seg (ADR 0052). Den deterministiske, alltid-tilgjengelige
 * triggeren er FORMELVERSJON: er en lagret skår beregnet med en eldre formelversjon enn den gjeldende
 * ratifiserte, er vurderingen utdatert og oppskriften bør kjøres på nytt. (Nye kilder / endret
 * ingrediens-sammensetning er andre triggere som hører til monitor-/apply-sporet – se ADR 0065/0067.)
 *
 * Disse funksjonene gjør INGEN I/O og er fullt testbare; CLI-laget (`handleReassess`) leser fil-køen
 * og utfører re-inntaket.
 */

/** Gjeldende ratifiserte oppskrifts-formelversjon per dimensjon. */
export const CURRENT_RECIPE_FORMULA_VERSIONS: Readonly<Record<string, string>> = {
  health: FORMULA_VERSIONS.healthRecipeV1,
  environment: FORMULA_VERSIONS.environmentRecipeV1,
  welfare: FORMULA_VERSIONS.welfareRecipeV1,
  ethics: FORMULA_VERSIONS.ethicsRecipeV1,
};

/** Er skåren utdatert? Kun dimensjoner med en kjent oppskrifts-formel vurderes (ellers aldri). */
export function isScoreStale(
  score: Pick<Score, "dimension" | "formulaVersion">,
  versions: Readonly<Record<string, string>> = CURRENT_RECIPE_FORMULA_VERSIONS,
): boolean {
  const current = versions[score.dimension];
  return current !== undefined && score.formulaVersion !== current;
}

/** Dimensjonene i en skåre-samling som er utdaterte (distinkt, i første-forekomst-rekkefølge). */
export function staleScoreDimensions(
  scores: readonly Score[],
  versions: Readonly<Record<string, string>> = CURRENT_RECIPE_FORMULA_VERSIONS,
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const score of scores) {
    if (isScoreStale(score, versions) && !seen.has(score.dimension)) {
      seen.add(score.dimension);
      result.push(score.dimension);
    }
  }
  return result;
}

export interface ReassessCandidateLike {
  id: string;
  status: string;
  recipeId?: string;
}

export interface ReassessPlanItem {
  candidateId: string;
  recipeId?: string;
  staleDimensions: string[];
}

/**
 * Hvilke PUBLISERTE kandidater som bør re-vurderes: de som har minst én utdatert skår. Ren funksjon –
 * kandidater + deres skårer inn, plan ut.
 */
export function planReassessment(input: {
  candidates: readonly ReassessCandidateLike[];
  scoresByCandidate: ReadonlyMap<string, readonly Score[]>;
  versions?: Readonly<Record<string, string>>;
}): ReassessPlanItem[] {
  const items: ReassessPlanItem[] = [];
  for (const candidate of input.candidates) {
    if (candidate.status !== "published") continue;
    const staleDimensions = staleScoreDimensions(
      input.scoresByCandidate.get(candidate.id) ?? [],
      input.versions,
    );
    if (staleDimensions.length > 0) {
      items.push({
        candidateId: candidate.id,
        ...(candidate.recipeId ? { recipeId: candidate.recipeId } : {}),
        staleDimensions,
      });
    }
  }
  return items;
}
