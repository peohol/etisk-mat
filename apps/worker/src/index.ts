/**
 * apps/worker – planlagt bakgrunnsprosessering (Inngest).
 *
 * I v1 er Inngest-/Supabase-tilkoblingen IKKE satt opp, og ingen nettverkskall gjøres herfra.
 * `standardizeRecipe` er likevel implementert som en frakoblet, komponerbar funksjon (prompt → runAgent
 * → validert Recipe), som tar en injisert `ModelClient` (stub i test/lokal; ekte adapter senere).
 * De øvrige workflowene er fortsatt plassholdere som kaster til de er implementert.
 */
import { workflows } from "./workflows";

export {
  workflows,
  searchSources,
  standardizeRecipe,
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
