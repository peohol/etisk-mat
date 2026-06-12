/**
 * apps/worker – planlagt bakgrunnsprosessering (Inngest).
 *
 * Inngest-triggeren er IKKE satt opp ennå. Workflowene (`standardizeRecipe` m.fl.) er komponerbare
 * funksjoner (prompt → runAgent → validert domeneobjekt) som tar en injisert `ModelClient`:
 * stub i tester, eller den EKTE Anthropic-adapteren `createAnthropicModelClient` (ADR 0050) når
 * `ANTHROPIC_API_KEY` finnes i miljøet. Røyktest: `pnpm agent:smoke` (dry-run som standard).
 */
import { workflows } from "./workflows";

export {
  DEFAULT_ANTHROPIC_MODEL,
  createAnthropicModelClient,
  stripJsonCodeFence,
} from "./modelClient/anthropicModelClient";
export { runImportPipeline } from "./pipeline/importPipeline";
export type {
  CandidateStorePort,
  CorpusPort,
  ImportCandidateInput,
  ImportPipelineDeps,
  ImportPipelineResult,
  RejectedCandidateStorePort,
} from "./pipeline/importPipeline";
export type {
  AnthropicMessagesTransport,
  AnthropicModelClientOptions,
} from "./modelClient/anthropicModelClient";

export {
  workflows,
  searchSources,
  extractRecipe,
  standardizeRecipe,
  dedupRecipe,
  gatherEvidence,
  buildIngredient,
  canonicalizeIngredient,
  runSkepticReview,
  generateExplanation,
  runMonitorReview,
} from "./workflows";
export type {
  PlannedWorkflow,
  SearchSourcesInput,
  SearchSourcesOptions,
  SearchSourcesOutcome,
  ExtractRecipeInput,
  ExtractRecipeOptions,
  DedupRecipeInput,
  DedupRecipeOptions,
  GatherEvidenceInput,
  GatherEvidenceOptions,
  StandardizeRecipeInput,
  StandardizeRecipeOptions,
  BuildIngredientInput,
  BuildIngredientOptions,
  CanonicalizeIngredientInput,
  CanonicalizeIngredientOptions,
  SkepticReviewInput,
  SkepticReviewOptions,
  GenerateExplanationInput,
  GenerateExplanationOptions,
  MonitorReviewInput,
  MonitorReviewOptions,
} from "./workflows";

/** Returnerer navnene på de planlagte workflowene. */
export function listPlannedWorkflows(): string[] {
  return workflows.map((workflow) => workflow.name);
}

// Kjøres modulen direkte (f.eks. `pnpm --filter @etisk-mat/worker dev`),
// skriver vi bare ut de planlagte workflowene. Ingen tjenester startes.
if (process.argv[1] && import.meta.url.endsWith(process.argv[1])) {
  console.log("Planlagte workflows (ikke implementert ennå):", listPlannedWorkflows().join(", "));
}
