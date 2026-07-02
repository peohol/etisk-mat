// Agent-prompter (v1, placeholder).
// VIKTIG: Disse modulene bygger kun prompt-tekst. De gjør ingen API-kall,
// kobler ikke til eksterne tjenester og utfører ingen crawling.

export { PROMPT_VERSIONS, SHARED_AGENT_RULES } from "./versions";
export type { PromptKey } from "./versions";

export { sourceSearchPrompt } from "./sourceSearch";
export type { SourceSearchContext } from "./sourceSearch";

export { recipeExtractionPrompt } from "./recipeExtraction";
export type { RecipeExtractionContext } from "./recipeExtraction";

export { recipeStandardizationPrompt } from "./recipeStandardization";
export type { RecipeStandardizationContext } from "./recipeStandardization";

export { RECIPE_STYLE_RULES } from "./styleGuide";

export { recipeDedupPrompt } from "./recipeDedup";
export type { RecipeDedupContext, RecipeDedupExistingRecipe } from "./recipeDedup";

export { ingredientExtractionPrompt } from "./ingredientExtraction";
export type { IngredientExtractionContext } from "./ingredientExtraction";

export { ingredientCanonicalizationPrompt } from "./ingredientCanonicalization";
export type {
  IngredientCanonicalizationContext,
  CanonicalIngredientCandidate,
} from "./ingredientCanonicalization";

export { recipeCanonicalizationPrompt } from "./recipeCanonicalization";
export type {
  RecipeCanonicalizationContext,
  RecipeCanonicalizationReference,
} from "./recipeCanonicalization";

export { evidenceGatheringPrompt } from "./evidenceGathering";
export type {
  EvidenceGatheringContext,
  EvidenceGatheringDimension,
  EvidenceSourceExcerpt,
} from "./evidenceGathering";

export { skepticReviewPrompt } from "./skepticReview";
export type { SkepticReviewContext } from "./skepticReview";

export { explanationGenerationPrompt } from "./explanationGeneration";
export type { ExplanationGenerationContext } from "./explanationGeneration";

export { monitorReviewPrompt } from "./monitorReview";
export type { MonitorReviewContext } from "./monitorReview";

export { guidedStepGenerationPrompt } from "./guidedStepGeneration";
export type {
  GuidedStepGenerationContext,
  GuidedStepIngredientContext,
} from "./guidedStepGeneration";

export { substitutionSuggestionPrompt } from "./substitutionSuggestion";
export type {
  SubstitutionSuggestionContext,
  SubstitutionSuggestionIngredientContext,
  SubstitutionSuggestionCandidate,
} from "./substitutionSuggestion";

export {
  welfareSourceClassificationPrompt,
  WELFARE_SOURCE_ANIMAL_OPTIONS,
} from "./welfareSourceClassification";
export type {
  WelfareSourceClassificationContext,
  WelfareSourceAnimalOption,
} from "./welfareSourceClassification";

export { gapFillSourceSelectionPrompt, GAP_FILL_DIMENSION_GUIDES } from "./gapFillSourceSelection";
export type {
  GapFillSourceSelectionContext,
  GapFillDimensionGuide,
} from "./gapFillSourceSelection";

export { imageGenerationPrompt } from "./imageGeneration";
export type { ImageGenerationContext } from "./imageGeneration";
