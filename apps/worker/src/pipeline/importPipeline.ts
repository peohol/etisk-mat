import type { ExtractedRecipe, ProvenanceRun, Recipe, RecipeCandidate } from "@etisk-mat/domain";
import type { ModelClient } from "@etisk-mat/agents";
import {
  runDedupStep,
  runExtractStep,
  runPrefilterStep,
  runStandardizeStep,
  startCandidate,
  type PipelineStores,
} from "./steps";

/**
 * Import-halvdelen av kandidat-orkestratoren (ADR 0052): fetched → prefiltered → extracted →
 * standardized → parsed → deduped, med forkastningsgrenene fra statusmaskinen.
 *
 * LAGRINGSUAVHENGIG (samme mønster som persistMatvaretabellenImport): alle oppslag/skriv går
 * gjennom injiserte porter (in-memory i test, fil-baserte for Routine-CLI-en, Supabase senere),
 * og modellen kjøres via en injisert `ModelClient`. Selve stegene bor i `steps.ts` – denne
 * funksjonen komponerer dem i prosess; pipeline-CLI-en (ADR 0053) kjører de samme stegene
 * ett og ett.
 */

export type {
  CandidateStorePort,
  CorpusPort,
  PipelineStores,
  RejectedCandidateStorePort,
  StepResult,
} from "./steps";
export {
  advanceCandidate,
  haltCandidate,
  recipeCanonicalizationReferences,
  recipeImportPolicyViolation,
  runCanonicalizeStep,
  runDedupStep,
  runExtractStep,
  recipeAssessmentSummary,
  recipeSubjectDescription,
  runExplainStep,
  runGatherEvidenceStep,
  runPrefilterStep,
  runScoreStep,
  runStandardizeStep,
  sourceRecordOf,
  standardizeSourceDescription,
  startCandidate,
} from "./steps";

export interface ImportPipelineDeps extends PipelineStores {
  client: ModelClient;
}

export interface ImportCandidateInput {
  /** Godkjent kilde (ADR 0051: approved + full + recipe). Orkestratoren stoler på kalleren her;
   *  publiserings-gaten verifiserer godkjenningen deterministisk før noe publiseres. */
  sourceRecordId: string;
  sourceUrl: string;
  /** Råinnhold fra snapshotet (crawleren leverer dette senere; manuell mating fungerer nå). */
  rawSourceContent: string;
  sourceTitle?: string;
}

export interface ImportPipelineResult {
  /** Kandidatens siste lagrede tilstand. */
  candidate: RecipeCandidate;
  /** ProvenanceRun-ene fra modellstegene, i kjørerekkefølge. */
  runs: ProvenanceRun[];
  outcome:
    | "imported"
    | "rejected_prefilter"
    | "rejected_not_a_recipe"
    | "rejected_duplicate"
    | "halted";
  /** Hvilket steg som stoppet kandidaten ved `halted`. */
  haltedAt?: "extract" | "standardize" | "dedup";
  extract?: ExtractedRecipe;
  /** Standardisert utkast (parser-felter inkludert) ved vellykket import. */
  recipe?: Recipe;
}

export async function runImportPipeline(
  input: ImportCandidateInput,
  deps: ImportPipelineDeps,
): Promise<ImportPipelineResult> {
  const runs: ProvenanceRun[] = [];

  let candidate = await startCandidate(input, deps);

  const prefilter = await runPrefilterStep(candidate, deps);
  candidate = prefilter.candidate;
  if (prefilter.outcome === "rejected") {
    return { candidate, runs, outcome: "rejected_prefilter" };
  }

  const extraction = await runExtractStep(candidate, input.rawSourceContent, deps.client, deps);
  if (extraction.run) runs.push(extraction.run);
  candidate = extraction.candidate;
  // Ekstraksjonen kan forkaste rent når råkilden ikke er en oppskrift (ADR 0134).
  if (extraction.outcome === "rejected") {
    return { candidate, runs, outcome: "rejected_not_a_recipe" };
  }
  if (extraction.outcome !== "advanced" || !extraction.data) {
    return { candidate, runs, outcome: "halted", haltedAt: "extract" };
  }

  const standardization = await runStandardizeStep(candidate, extraction.data, deps.client, deps);
  if (standardization.run) runs.push(standardization.run);
  candidate = standardization.candidate;
  if (standardization.outcome !== "advanced" || !standardization.data) {
    return { candidate, runs, outcome: "halted", haltedAt: "standardize" };
  }

  const dedup = await runDedupStep(
    candidate,
    { extract: extraction.data, recipe: standardization.data },
    deps.client,
    deps,
  );
  if (dedup.run) runs.push(dedup.run);
  candidate = dedup.candidate;
  if (dedup.outcome === "rejected") {
    return { candidate, runs, outcome: "rejected_duplicate", extract: extraction.data };
  }
  if (dedup.outcome !== "advanced") {
    return { candidate, runs, outcome: "halted", haltedAt: "dedup" };
  }

  return {
    candidate,
    runs,
    outcome: "imported",
    extract: extraction.data,
    recipe: standardization.data,
  };
}
