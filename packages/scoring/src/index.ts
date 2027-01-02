// Skåringsmodul: versjonerte, forklarbare skåringsformler (godkjent metodikk, ADR 0032-0037).
// Avbildningene er foreløpige og kalibrerbare; all output bærer confidence og caveats.

export { FORMULA_VERSIONS } from "./versions";
export type { FormulaKey } from "./versions";
export type { IngredientScoringInput, RecipeScoringInput, ResolvedRecipeIngredient } from "./types";

export { healthScoreV1 } from "./healthV1";
export type { HealthScoreV1Options } from "./healthV1";

// Utvidet nutrient-profiling-helseskår (health@1.2.0, ADR 0100). 1.1.0 beholdes som fallback.
export {
  healthScoreV2,
  computeHealthV2,
  profileFromUnitMap,
  mapEnergyDensityPer100g,
  mapFiberPer100g,
  mapFiberDensityPer100kcal,
  mapProteinDensityPer100kcal,
  mapMicronutrientAdequacy,
  mapAddedSugarBurden,
  mapSaltBurdenPer100g,
  mapSaltBurdenPerServing,
  mapSatFatBurdenPer100g,
  mapCarbohydrateQuality,
  mapFatQuality,
  HEALTH_V2_SUBSCORE_WEIGHTS,
  HEALTH_V2_RESERVED_WEIGHT,
  HEALTH_V2_INSCOPE_WEIGHT_TOTAL,
  HEALTH_V2_NOT_SCORED,
  MICRONUTRIENT_UNITS,
  MICRONUTRIENT_REFERENCE_PER_100KCAL,
  ADDED_SUGAR_PROXY_CONFIDENCE_FACTOR,
} from "./healthV2";
export type {
  HealthScoreV2Options,
  HealthV2Profile,
  HealthV2Subscore,
  HealthV2Computation,
} from "./healthV2";
export { recipeHealthScoreV2 } from "./recipeHealthV2";
export type { RecipeHealthV2Input, RecipeHealthV2Options } from "./recipeHealthV2";

// Datadrevet valg av ingrediens-helseformel: health@1.2.0 ved utvidet data, ellers health@1.1.0.
export { ingredientHealthScore, hasExtendedHealthData } from "./ingredientHealth";
export type { IngredientHealthScoreOptions } from "./ingredientHealth";
export {
  ENVIRONMENT_SUBSCORE_WEIGHTS,
  environmentMappings,
  environmentScoreV1,
} from "./environmentV1";
export type { EnvironmentScoreV1Options } from "./environmentV1";
export { welfareScoreV1, isScorableWelfareEvidence, WELFARE_CRITICAL_THRESHOLD } from "./welfareV1";
export type { WelfareScoreV1Options, WelfareScoreV1Result } from "./welfareV1";
export { ethicsScoreV1 } from "./ethicsV1";
export {
  mapBeefWelfareRubric,
  mapBroilerWelfareRubric,
  mapDairyCattleWelfareRubric,
  mapDuckWelfareRubric,
  mapFishWelfareRubric,
  mapGoatWelfareRubric,
  mapHenWelfareRubric,
  mapPigWelfareRubric,
  mapSheepWelfareRubric,
  mapTurkeyWelfareRubric,
  mapWildFishWelfareRubric,
  mortalityToHealthSubscore,
} from "./welfareRubric";
export { mapDeforestationRisk } from "./deforestationRubric";
export type { DeforestationRisk, DeforestationRiskResult } from "./deforestationRubric";
export type {
  BeefWelfareRubricInput,
  BroilerWelfareRubricInput,
  CattleWelfareRubricInput,
  DuckWelfareRubricInput,
  FishWelfareRubricInput,
  FishWelfareRubricResult,
  FishWelfareRubricSubscore,
  GoatWelfareRubricInput,
  HenWelfareRubricInput,
  PigWelfareRubricInput,
  SheepWelfareRubricInput,
  TurkeyWelfareRubricInput,
  WqUnit,
} from "./welfareRubric";
export type { EthicsScoreV1Input, EthicsScoreV1Options, EthicsScoreV1Result } from "./ethicsV1";

// Tetthetsbasert masseberegning (volum → masse). Forklarbart hjelpelag, ingen skåring.
export {
  resolveIngredientMassGrams,
  withCoatingShares,
  resolveRecipeIngredientMasses,
  resolveRecipeMassLines,
  estimateRecipeTotalMassGrams,
  estimateServingMassGrams,
  unresolvedLineUpperBoundGrams,
  MAX_PLAUSIBLE_FOOD_DENSITY_G_PER_ML,
} from "./mass";
export { missingMassCaveats, unresolvedWeightLines } from "./unresolvedWeight";
export { checkSubRecipeLink } from "./subRecipeLink";
export type { SubRecipeLinkCheck, SubRecipeLinkProblem } from "./subRecipeLink";
export type { UnresolvedWeightLineRef } from "./unresolvedWeight";
export type {
  IngredientMassResult,
  RecipeMassEstimate,
  RecipeMassLines,
  RecipeServingMassEstimate,
  MassResolutionReason,
  UnresolvedMassLine,
} from "./mass";

// Underoppskrift-utflating (ADR 0120): flat-ut-lag som lar foreldrerettens skår beregnes fra
// underoppskriftens FAKTISKE råvarer (massevektet, prinsipp 8), ikke fra dens ferdige skår.
export {
  buildEffectiveRecipe,
  ingredientIdsWithSubRecipes,
  linesWithSubRecipes,
  weightFactsUsed,
  MAX_SUBRECIPE_DEPTH,
} from "./subRecipeFlatten";
export type { EffectiveRecipeResult, FlattenContext, SubRecipeExpansion } from "./subRecipeFlatten";

// Oppskriftsskårer (ADR 0037/0175): per 100 g, fra underliggende data. `recipeScoresV2` bruker den
// kalorivektede dyrevelferden (`welfare-recipe@2.1.0`) og den felles etikkformelen (`ethics-recipe@2.0.0`).
export { recipeScoresV2 } from "./recipeScoresV2";
export type {
  RecipeScoresV2Input,
  RecipeScoresV2Options,
  RecipeScoresV2Result,
} from "./recipeScoresV2";
export { computeRecipeWelfareV2 } from "./recipeWelfareV2";
export { WELFARE_POLICY, WELFARE_RECIPE_POWER_MEAN_R } from "./welfarePolicy";
export type { WelfarePolicy } from "./welfarePolicy";
export type { WelfareGapResolution, WelfareLoan } from "./welfareGap";
export {
  BORROWED_WELFARE,
  SEA_PHASE_MORTALITY_PCT_2025,
  SOURCE_ANIMAL_WELFARE,
} from "./sourceAnimalWelfare";
export type { BorrowedWelfare, SourceAnimalWelfare } from "./sourceAnimalWelfare";
export type {
  RecipeWelfareLineV2,
  RecipeWelfareV2Result,
  RecipeWelfareV2Options,
} from "./recipeWelfareV2";
export {
  composeRecipeEthicsV2,
  recipeEthicsScoreV2,
  ETHICS_RECIPE_V2_EXPONENTS,
} from "./recipeEthicsV2";

// Faktabaserte per-porsjon-næringsmengder (ingen Score, ingen normalisering). Se ADR 0021.
export {
  closedGapsForRecipe,
  estimateRecipeNutrientsPerServing,
  findNutrientValue,
  NUTRIENT_UNITS,
  ENERGY_UNITS,
  REPORTED_MICRONUTRIENT_UNITS,
} from "./recipeNutrients";
export type {
  RecipeNutrientsInput,
  RecipeNutrientsPerServing,
  NutrientPerServing,
  NutrientUnit,
  EnergyPerServing,
  EnergyUnit,
  MicronutrientPerServing,
  MicronutrientUnit,
} from "./recipeNutrients";

// Energigrunnlag for kcal-skalering (Fase 8): tilstrekkelig (≥ 0,9) dekning, anti-overdriv, anslagsmerking.
export { energyBaseForScaling } from "./energyBase";
export { portionNumbersOf } from "./portionNumbers";
// Felles dekningsgate for masse-vektede summer (energi, pris; ADR 20261214-0rc7).
export {
  MIN_MASS_DATA_COVERAGE,
  dataMassCoverage,
  isNegligibleMassLine,
  meetsMassDataCoverage,
  meetsMassResolutionCoverage,
} from "./massCoverage";
export type { MassCoverageBasis } from "./massCoverage";
export type { EnergyBaseForScaling, EnergyBaseForScalingOptions } from "./energyBase";

// Referanseverdier for «% av anbefalt daglig inntak» (multi-kategori). Se ADR 0102.
export {
  percentOfReferenceIntake,
  formatReferencePercent,
  referenceCategoryById,
  REFERENCE_INTAKE_CATEGORIES,
  DEFAULT_REFERENCE_CATEGORY_ID,
  DEFAULT_REFERENCE_CATEGORY,
} from "./referenceIntake";
export type {
  ReferenceIntakeCategory,
  NutrientReferenceValue,
  ReferenceKind,
  ReferencePercentResult,
} from "./referenceIntake";

// Kalibrerings-PROVENANS for helseskåren `health@1.2.1` (terskel → kilde). Se ADR 0077/0101.
export {
  HEALTH_CALIBRATION_PROVENANCE_VERSION,
  HEALTH_CALIBRATION_FORMULA_VERSION,
  HEALTH_CALIBRATION_LIVE,
  HEALTH_CALIBRATION_ANCHORS,
  HEALTH_MICRONUTRIENT_CALIBRATION,
  calibrationSourceRecordIds,
  helsedirAnchoredCalibration,
} from "./healthCalibrationProvenance";
export type {
  CalibrationAnchor,
  CalibrationLiveKey,
  MicronutrientCalibrationProvenance,
} from "./healthCalibrationProvenance";

// Kostråd-drevet matgruppe-komponent (vedtatt, ADR 0108) – foundation: anker-datasett + klassifisering
// + ren beregning. ENNÅ IKKE koblet inn i helse-formelen (formel-byttet til health@1.3.0 er et eget steg).
export {
  KOSTRAD_ANCHORS,
  KOSTRAD_ANCHORS_VERSION,
  KOSTRAD_SOURCE_RECORD_ID,
  KOSTRAD_PUBLISHER,
  KOSTRAD_LICENSE,
  KOSTRAD_RETRIEVED_AT,
  KOSTRAD_SOURCE_URLS,
  kostradAnchor,
} from "./kostradAnchors";
export type { KostradAnchor, KostradDirection } from "./kostradAnchors";
export {
  mapFoodGroupAlignment,
  aggregateFoodGroupAlignment,
  FOOD_GROUP_ALIGNMENT_VERSION,
  FOOD_GROUP_ALIGNMENT_WEIGHT,
  FOOD_GROUP_ALIGNMENT_VALUE,
  FOOD_GROUP_LABELS_NB,
} from "./foodGroupAlignment";
export type {
  KostradFoodGroup,
  FoodGroupRefinement,
  FoodGroupAlignment,
  FoodGroupMassPart,
  AggregatedFoodGroupAlignment,
} from "./foodGroupAlignment";
export {
  KOSTRAD_FOOD_GROUP_REFINEMENTS,
  KOSTRAD_FOOD_GROUP_REFINEMENTS_VERSION,
  foodGroupRefinementFor,
} from "./foodGroupRefinements";

// Faktabaserte per-porsjon-miljømengder (ingen Score, ingen normalisering). Speiler recipeNutrients.
export {
  estimateRecipeEnvironmentPerServing,
  findEnvironmentPerGram,
  hasClimateValue,
  hasEnvironmentCoverage,
  ENVIRONMENT_UNITS,
} from "./recipeEnvironment";
export type {
  RecipeEnvironmentInput,
  RecipeEnvironmentPerServing,
  EnvironmentAmountPerServing,
  EnvironmentUnit,
} from "./recipeEnvironment";

// Faktabasert kostnad per porsjon (ingen Score, ingen normalisering). Speiler recipeNutrients.
export { estimateLinePrice, estimateRecipePricePerServing, findPricePerGram } from "./recipePrice";
export type {
  RecipePriceInput,
  RecipePricePerServing,
  PricePerServing,
  RecipePriceLineItem,
} from "./recipePrice";

// Sorteringen «Mest for pengene» (docs/scoring/value-for-money-1.0.0.md).
export { VALUE_FOR_MONEY_PARAMETERS, priceScore, valueForMoney } from "./valueForMoney";
export type { ValueForMoneyParameters } from "./valueForMoney";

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
export type { RecipePublishabilityInput, RecipePublishabilityResult } from "./recipePublishability";

// Veiledet matlagingsmodus: deterministisk steg-bygger (recipe → RecipeStep[]). Se ADR 0026.
export { buildGuidedSteps } from "./guidedSteps";
export type { BuildGuidedStepsInput } from "./guidedSteps";
