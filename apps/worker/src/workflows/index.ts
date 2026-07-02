import type { PlannedWorkflow } from "./types";
import { searchSourcesWorkflow } from "./searchSources";
import { extractRecipeWorkflow } from "./extractRecipe";
import { standardizeRecipeWorkflow } from "./standardizeRecipe";
import { dedupRecipeWorkflow } from "./dedupRecipe";
import { gatherEvidenceWorkflow } from "./gatherEvidence";
import { buildIngredientWorkflow } from "./buildIngredient";
import { canonicalizeIngredientWorkflow } from "./canonicalizeIngredient";
import { canonicalizeRecipeIngredientsWorkflow } from "./canonicalizeRecipeIngredients";
import { skepticReviewWorkflow } from "./skepticReview";
import { generateExplanationWorkflow } from "./generateExplanation";
import { generateGuidedStepsWorkflow } from "./generateGuidedSteps";
import { suggestSubstitutionsWorkflow } from "./suggestSubstitutions";
import { suggestWelfareSourceWorkflow } from "./suggestWelfareSource";
import { suggestGapFillWorkflow } from "./suggestGapFill";
import { suggestEntityImageWorkflow } from "./suggestEntityImage";
import { monitorReviewWorkflow } from "./monitorReview";
import { scoreRecipeWorkflow } from "./scoreRecipe";

export type { PlannedWorkflow } from "./types";

export { searchSources } from "./searchSources";
export type {
  SearchSourcesInput,
  SearchSourcesOptions,
  SearchSourcesOutcome,
} from "./searchSources";

export { extractRecipe } from "./extractRecipe";
export type { ExtractRecipeInput, ExtractRecipeOptions } from "./extractRecipe";

export { standardizeRecipe } from "./standardizeRecipe";
export type { StandardizeRecipeInput, StandardizeRecipeOptions } from "./standardizeRecipe";

export { dedupRecipe } from "./dedupRecipe";
export type { DedupRecipeInput, DedupRecipeOptions } from "./dedupRecipe";

export { gatherEvidence } from "./gatherEvidence";
export type { GatherEvidenceInput, GatherEvidenceOptions } from "./gatherEvidence";

export { buildIngredient } from "./buildIngredient";
export type { BuildIngredientInput, BuildIngredientOptions } from "./buildIngredient";

export { canonicalizeIngredient } from "./canonicalizeIngredient";
export type {
  CanonicalizeIngredientInput,
  CanonicalizeIngredientOptions,
} from "./canonicalizeIngredient";

export { canonicalizeRecipeIngredients } from "./canonicalizeRecipeIngredients";
export type {
  CanonicalizeRecipeIngredientsInput,
  CanonicalizeRecipeIngredientsOptions,
} from "./canonicalizeRecipeIngredients";

export { runSkepticReview } from "./skepticReview";
export type { SkepticReviewInput, SkepticReviewOptions } from "./skepticReview";

export { generateExplanation } from "./generateExplanation";
export type { GenerateExplanationInput, GenerateExplanationOptions } from "./generateExplanation";

export { generateGuidedSteps } from "./generateGuidedSteps";
export type { GenerateGuidedStepsInput, GenerateGuidedStepsOptions } from "./generateGuidedSteps";

export { suggestSubstitutions } from "./suggestSubstitutions";
export type {
  SuggestSubstitutionsInput,
  SuggestSubstitutionsOptions,
} from "./suggestSubstitutions";

export { suggestWelfareSource } from "./suggestWelfareSource";
export type {
  SuggestWelfareSourceInput,
  SuggestWelfareSourceOptions,
} from "./suggestWelfareSource";

export { suggestGapFill } from "./suggestGapFill";
export type { SuggestGapFillInput, SuggestGapFillOptions } from "./suggestGapFill";

export {
  suggestEntityImage,
  ENTITY_IMAGE_GENERATION_WIDTH,
  ENTITY_IMAGE_GENERATION_HEIGHT,
} from "./suggestEntityImage";
export type {
  SuggestEntityImageInput,
  SuggestEntityImageOptions,
  SuggestEntityImageResult,
} from "./suggestEntityImage";

export { runMonitorReview } from "./monitorReview";
export type { MonitorReviewInput, MonitorReviewOptions } from "./monitorReview";

export const workflows: PlannedWorkflow[] = [
  searchSourcesWorkflow,
  extractRecipeWorkflow,
  standardizeRecipeWorkflow,
  dedupRecipeWorkflow,
  gatherEvidenceWorkflow,
  buildIngredientWorkflow,
  canonicalizeIngredientWorkflow,
  canonicalizeRecipeIngredientsWorkflow,
  skepticReviewWorkflow,
  generateExplanationWorkflow,
  generateGuidedStepsWorkflow,
  suggestSubstitutionsWorkflow,
  suggestWelfareSourceWorkflow,
  suggestGapFillWorkflow,
  suggestEntityImageWorkflow,
  monitorReviewWorkflow,
  scoreRecipeWorkflow,
];
