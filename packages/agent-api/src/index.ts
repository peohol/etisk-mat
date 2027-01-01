// Agent-API (ADR 0177): én lukket handlingsliste for agentenes arbeid med innholdet, eksponert over
// HTTP/CLI nå og MCP senere. Kjernen er transportuavhengig; adapterne ligger i `supabase.ts`.

export {
  ACTIONS,
  AGENT_FILLABLE_GAP_DIMENSIONS,
  findAction,
  normalizeSearchText,
  IMPACT_UNAVAILABLE,
  MASS_UNAVAILABLE,
  NUTRITION_UNAVAILABLE,
  rejectedFillTask,
} from "./actions";
export type { ActionDefinition, ActionName, ActionResult } from "./actions";
export {
  AgentApiRequest,
  authenticate,
  describeActions,
  dispatch,
  dispatchAs,
  httpStatusFor,
} from "./dispatch";
export type { AgentApiResponse } from "./dispatch";
export { effectiveRecipeForAgent } from "./recipeOverrides";
export { generateAgentKey, hashAgentKey, parseBearer } from "./auth";
export { handleMcpMessage, handleMcpRequest } from "./mcp";
export type { McpHttpOutcome } from "./mcp";
export type {
  BorrowableWeights,
  BorrowedWeightPort,
  BorrowedWeightProposal,
  WeightMeasure,
} from "./borrowedWeight";
export type {
  ImageBrief,
  ImagePort,
  ImageRejection,
  ImageRejectionCode,
  ImageRejectionDetails,
  ImageSubject,
  ImageSubmission,
  ImageSubmissionOutcome,
} from "./images";
export { DEFAULT_LISTED_GAP_STATES, GapState } from "./notApplicable";
export type { NotApplicableChangeOutcome, NotApplicablePort } from "./notApplicable";
export { createSupabaseNotApplicablePort } from "./notApplicableSupabase";
export {
  createQueuePort,
  createSupabaseAgentApiPorts,
  fromAgentTaskRow,
  interpretQueueEnvelope,
} from "./supabase";
export type { QueueRpc } from "./supabase";
export type {
  AgentApiPorts,
  AuditPort,
  Caller,
  ClaimOutcome,
  CompleteOutcome,
  ContentPort,
  EnqueueInput,
  GapFillOutcome,
  GapFillRejection,
  GapPort,
  IngredientCurrentNutrition,
  NutritionUnavailable,
  DataUnavailable,
  IngredientCurrentImpact,
  IngredientCurrentMass,
  IngredientMassFact,
  NutritionValue,
  OpenGap,
  QueueOutcome,
  QueuePort,
} from "./ports";
export { PRICE_LOOKUP_KEY_RULE } from "./priceActions";
export type {
  IngredientCurrentPrice,
  PriceCandidate,
  PricePort,
  PriceSearchOutcome,
  PriceUpdateOutcome,
} from "./priceActions";
export {
  buildIngredientIndex,
  checkChoice,
  dedupKey,
  dedupTokens,
  exactMatches,
  nameSimilarity,
  nearMatches,
  NEW_INGREDIENT_CHOICES,
  sameName,
} from "./ingredientDedup";
export { ingredientIdFor } from "./ingredientLookup";
export type { NewIngredientChoice } from "./ingredientDedup";
export { NEW_INGREDIENT_REVIEW_DETAIL } from "./newIngredients";
export type { NewIngredientPort, PipelineIngredientSync } from "./newIngredients";
export { createSupabaseNewIngredientPort } from "./newIngredientsSupabase";
export type {
  ClarificationOutcome,
  ClarificationPort,
  ClarificationRejection,
  RaiseClarificationInput,
} from "./clarification";
export { listAllClarifications } from "./clarification";
export {
  createClarificationPort,
  createSupabaseClarificationPort,
  fromClarificationRow,
} from "./clarificationSupabase";
export {
  AGENT_RECIPE_ISSUE_KINDS,
  agentActionsForIssue,
  type ProposedRecipeResolution,
  type AwaitingRerun,
  type HeldBackRecipe,
  type RecipeIssuePort,
  type RecipeIssueRecipe,
  type RecipeIssueView,
  type RecipeResolutionRejection,
  type DrainedShareLookup,
  type PackageWeightLookup,
  type PackageWeightRequest,
  type RecipePortionBasis,
  type RecipeServingsBasis,
} from "./recipeIssues";
export type { RecipeMenuFactsPort } from "./recipeMenuFacts";
export { createSupabaseRecipeMenuFactsPort, fromMenuFactsRow } from "./recipeMenuFactsSupabase";
export type {
  RecipeDecisionDetail,
  RecipeDecisionPort,
  RecipeDecisionRejection,
  RecipeDecisionView,
} from "./recipeDecisions";
export {
  IMPORT_FOLLOW_UP_AFTER_MINUTES,
  IMPORT_STUCK_AFTER_HOURS,
  MAX_WAITING_IMPORTS,
  type RecipeImportPort,
  type RecipeImportState,
  type RecipeImportView,
  type SubmitLinksOutcome,
} from "./recipeImports";
export { importFollowUpTask } from "./recipeImports";
export type { PipelineRunPort, PipelineRunView } from "./recipeFlow";
