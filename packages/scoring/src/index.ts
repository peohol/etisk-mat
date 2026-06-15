// Skåringsmodul: versjonerte, forklarbare skåringsformler (godkjent metodikk, ADR 0032-0037).
// Avbildningene er foreløpige og kalibrerbare; all output bærer confidence og caveats.

export { FORMULA_VERSIONS } from "./versions";
export type { FormulaKey } from "./versions";
export type {
  IngredientScoringInput,
  RecipeScoringInput,
  ResolvedRecipeIngredient,
} from "./types";

export { healthScoreV1 } from "./healthV1";
export type { HealthScoreV1Options } from "./healthV1";
export { environmentScoreV1 } from "./environmentV1";
export type { EnvironmentScoreV1Options } from "./environmentV1";
export { welfareScoreV1, isWelfareApplicableCategory, WELFARE_CRITICAL_THRESHOLD } from "./welfareV1";
export type { WelfareScoreV1Options, WelfareScoreV1Result } from "./welfareV1";
export { ethicsScoreV1 } from "./ethicsV1";
export {
  mapDairyCattleWelfareRubric,
  mapFishWelfareRubric,
  mapHenWelfareRubric,
  mortalityToHealthSubscore,
} from "./welfareRubric";
export { mapDeforestationRisk } from "./deforestationRubric";
export type { DeforestationRisk, DeforestationRiskResult } from "./deforestationRubric";
export type {
  CattleWelfareRubricInput,
  FishWelfareRubricInput,
  FishWelfareRubricResult,
  FishWelfareRubricSubscore,
  HenWelfareRubricInput,
  WqUnit,
} from "./welfareRubric";
export type { EthicsScoreV1Input, EthicsScoreV1Options, EthicsScoreV1Result } from "./ethicsV1";

// Tetthetsbasert masseberegning (volum → masse). Forklarbart hjelpelag, ingen skåring.
export {
  resolveIngredientMassGrams,
  resolveRecipeIngredientMasses,
  resolveRecipeMassLines,
  estimateRecipeTotalMassGrams,
  estimateServingMassGrams,
} from "./mass";
export type {
  IngredientMassResult,
  RecipeMassEstimate,
  RecipeMassLines,
  RecipeServingMassEstimate,
  MassResolutionReason,
} from "./mass";

// Godkjente oppskriftsskårer (forslag 05, ADR 0037): per 100 g, fra underliggende data.
export { recipeScoresV1 } from "./recipeScoresV1";
export type {
  RecipeScoresV1Input,
  RecipeScoresV1Options,
  RecipeScoresV1Result,
  RecipeWelfareV1Result,
} from "./recipeScoresV1";


// Faktabaserte per-porsjon-næringsmengder (ingen Score, ingen normalisering). Se ADR 0021.
export {
  estimateRecipeNutrientsPerServing,
  findNutrientValue,
  NUTRIENT_UNITS,
  ENERGY_UNITS,
} from "./recipeNutrients";
export type {
  RecipeNutrientsInput,
  RecipeNutrientsPerServing,
  NutrientPerServing,
  NutrientUnit,
  EnergyPerServing,
  EnergyUnit,
} from "./recipeNutrients";

// Faktabaserte per-porsjon-miljømengder (ingen Score, ingen normalisering). Speiler recipeNutrients.
export {
  estimateRecipeEnvironmentPerServing,
  findEnvironmentPerGram,
  ENVIRONMENT_UNITS,
} from "./recipeEnvironment";
export type {
  RecipeEnvironmentInput,
  RecipeEnvironmentPerServing,
  EnvironmentAmountPerServing,
  EnvironmentUnit,
} from "./recipeEnvironment";

// Faktabasert kostnad per porsjon (ingen Score, ingen normalisering). Speiler recipeNutrients.
export { estimateRecipePricePerServing, findPricePerGram } from "./recipePrice";
export type {
  RecipePriceInput,
  RecipePricePerServing,
  PricePerServing,
  RecipePriceLineItem,
} from "./recipePrice";

// Provenance-dekning for masse-faktatall (ren sjekk, ingen håndheving). Se ADR 0022.
export {
  assessMassProvenanceCoverage,
  recipeLineCanonicalQuantityAttribute,
} from "./provenanceCoverage";
export type {
  MassProvenanceCoverageInput,
  MassProvenanceCoverageResult,
  LineMassProvenanceStatus,
  RequiredMassFact,
  AcceptableProvenance,
  AttributeRef,
} from "./provenanceCoverage";

// Kildegodkjenning for bevis (ren sjekk, ingen håndheving). Se ADR 0022.
export { assessEvidenceSourceApproval } from "./evidenceSourceApproval";
export type {
  EvidenceSourceApprovalInput,
  EvidenceSourceApprovalResult,
  EvidenceApprovalStatus,
  EvidenceApprovalReason,
} from "./evidenceSourceApproval";

// Samlet provenance-/kildegate for en oppskrift (komponerer de to over). Se ADR 0022.
export { assessRecipePublishability } from "./recipePublishability";
export type {
  RecipePublishabilityInput,
  RecipePublishabilityResult,
} from "./recipePublishability";

// Veiledet matlagingsmodus: deterministisk steg-bygger (recipe → RecipeStep[]). Se ADR 0026.
export { buildGuidedSteps } from "./guidedSteps";
export type { BuildGuidedStepsInput } from "./guidedSteps";
