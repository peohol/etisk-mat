// Repository-lag (v1).
//
// Et lagringsuavhengig grensesnitt som håndhever at all data valideres mot
// domeneskjema (Zod) før lagring. In-memory-implementasjonen brukes i test og
// lokal utvikling; en Supabase/Postgres-implementasjon kan følge samme kontrakt.
// Ingen ekstern tilkobling i v1.

export type { Repository } from "./types";
export {
  RepositoryError,
  RepositoryValidationError,
  EntityNotFoundError,
  DuplicateEntityError,
} from "./errors";
export { InMemoryRepository } from "./inMemory";
export type { InMemoryRepositoryOptions } from "./inMemory";

// Kontrakt/policy for fremtidig produksjonslagring (ingen Supabase-avhengighet).
export {
  DEFAULT_PRODUCTION_POLICY,
  FIXTURE_POLICY,
  DEFAULT_REFERENCE_POLICY,
  idMeetsPolicy,
} from "./policy";
export type {
  ProductionRepositoryPolicy,
  ReferenceValidationPolicy,
  RepositoryContext,
  ProductionRepositoryOptions,
} from "./policy";

// Supabase-backet SourceRecord-repository (Fase 8B-1). Server-side; ingen klientbruk.
export { SupabaseSourceRecordRepository } from "./supabase/sourceRecordRepository";
export { createSupabaseSourceRecordStore } from "./supabase/sourceRecordStore";
export { createSupabaseServerClient } from "./supabase/client";
export type { SupabaseClient } from "./supabase/client";
export { toSourceRecordRow, fromSourceRecordRow } from "./supabase/sourceRecordRow";
export type { SourceRecordRow, SourceRecordRowStore } from "./supabase/sourceRecordRow";

// Supabase-backet SourceSnapshot- og EvidenceItem-repository (Fase 8B-2A).
export { SupabaseSourceSnapshotRepository } from "./supabase/sourceSnapshotRepository";
export { createSupabaseSourceSnapshotStore } from "./supabase/sourceSnapshotStore";
export { toSourceSnapshotRow, fromSourceSnapshotRow } from "./supabase/sourceSnapshotRow";
export type { SourceSnapshotRow, SourceSnapshotRowStore } from "./supabase/sourceSnapshotRow";

export { SupabaseEvidenceItemRepository } from "./supabase/evidenceItemRepository";
export { createSupabaseEvidenceItemStore } from "./supabase/evidenceItemStore";
export { toEvidenceItemRow, fromEvidenceItemRow } from "./supabase/evidenceItemRow";
export type { EvidenceItemRow, EvidenceItemRowStore } from "./supabase/evidenceItemRow";

// Referansesjekk-porter: én sammensatt for kilde-flyten + smale, enkeltansvarlige porter
// (Fase 9B-2B). Direkte Supabase-fabrikker for eksistens-sjekk per referansetype.
export {
  createReferenceChecker,
  createSupabaseEvidenceReferenceChecker,
  createSupabaseIngredientReferenceChecker,
  createSupabaseSourceSnapshotReferenceChecker,
  createSupabaseSourceRecordReferenceChecker,
} from "./supabase/referenceChecker";
export type {
  ReferenceChecker,
  ReferenceCheckerStores,
  SourceRecordReferenceChecker,
  SourceSnapshotReferenceChecker,
  EvidenceReferenceChecker,
  IngredientReferenceChecker,
} from "./supabase/referenceChecker";

// Liten, delt referansesjekk-port for provenance-kjøringer (Fase 8B-2C-ii-d / 9B-2A).
export { createSupabaseProvenanceRunReferenceChecker } from "./supabase/provenanceRunReferenceChecker";
export type { ProvenanceRunReferenceChecker } from "./supabase/provenanceRunReferenceChecker";

// Supabase-backet Ingredient- og IngredientAlias-repository (Fase 8B-2B).
export { SupabaseIngredientRepository } from "./supabase/ingredientRepository";
export { createSupabaseIngredientStore } from "./supabase/ingredientStore";
export { toIngredientRow, fromIngredientRow } from "./supabase/ingredientRow";
export type { IngredientRow, IngredientRowStore, StoredIngredient } from "./supabase/ingredientRow";

export { SupabaseIngredientAliasRepository } from "./supabase/ingredientAliasRepository";
export { createSupabaseIngredientAliasStore } from "./supabase/ingredientAliasStore";
export { toIngredientAliasRow, fromIngredientAliasRow } from "./supabase/ingredientAliasRow";
export type { IngredientAliasRow, IngredientAliasRowStore } from "./supabase/ingredientAliasRow";

// Supabase-backet Recipe-repository (Fase 8B-2C-i).
export { SupabaseRecipeRepository } from "./supabase/recipeRepository";
export { createSupabaseRecipeStore } from "./supabase/recipeStore";
export { toRecipeRow, fromRecipeRow, toRecipeIngredientRow } from "./supabase/recipeRow";
export type {
  RecipeRow,
  RecipeIngredientRow,
  RecipeRowStore,
  StoredRecipe,
} from "./supabase/recipeRow";

// Supabase-backet RecipeStep-repository (matlagingsmodus fase 3; ADR 0027).
export { SupabaseRecipeStepRepository } from "./supabase/recipeStepRepository";
export { createSupabaseRecipeStepStore } from "./supabase/recipeStepStore";
export { fromRecipeStepRow } from "./supabase/recipeStepRow";
export type { RecipeStepRow, RecipeStepRowStore } from "./supabase/recipeStepRow";

// Supabase-backet IngredientSubstitution-repository (Fase 7; ADR 0124).
export { SupabaseIngredientSubstitutionRepository } from "./supabase/ingredientSubstitutionRepository";
export { createSupabaseIngredientSubstitutionStore } from "./supabase/ingredientSubstitutionStore";
export { fromIngredientSubstitutionRow } from "./supabase/ingredientSubstitutionRow";
export type {
  IngredientSubstitutionRow,
  IngredientSubstitutionRowStore,
} from "./supabase/ingredientSubstitutionRow";

// Supabase-backet IngredientDataBorrow-repository (deklarative datalån; ADR 0130/0131).
export { SupabaseIngredientDataBorrowRepository } from "./supabase/ingredientDataBorrowRepository";
export { createSupabaseIngredientDataBorrowStore } from "./supabase/ingredientDataBorrowStore";
export { fromIngredientDataBorrowRow } from "./supabase/ingredientDataBorrowRow";
export type {
  IngredientDataBorrowRow,
  IngredientDataBorrowRowStore,
} from "./supabase/ingredientDataBorrowRow";

// Supabase-backet IngredientDisplayOverride-repository (redigerbart visningsnavn/kategori; ADR 0152-mønster).
export { SupabaseIngredientDisplayOverrideRepository } from "./supabase/ingredientDisplayOverrideRepository";
export { createSupabaseIngredientDisplayOverrideStore } from "./supabase/ingredientDisplayOverrideStore";
export { fromIngredientDisplayOverrideRow } from "./supabase/ingredientDisplayOverrideRow";
export type {
  IngredientDisplayOverrideRow,
  IngredientDisplayOverrideRowStore,
} from "./supabase/ingredientDisplayOverrideRow";

// Supabase-backet FoodCategory-repository (admin-redigerbare matvarekategorier + plasseringer).
export { SupabaseFoodCategoryRepository } from "./supabase/foodCategoryRepository";
export { createSupabaseFoodCategoryStore } from "./supabase/foodCategoryStore";
export {
  fromFoodCategoryRow,
  fromIngredientCategoryPlacementRow,
} from "./supabase/foodCategoryRow";
export type {
  FoodCategoryRow,
  FoodCategoryRowStore,
  IngredientCategoryPlacementRow,
} from "./supabase/foodCategoryRow";

// Supabase-backet IngredientGapHint-repository («fyll hull»-hint til agent-innboksen; Fase 5).
export { SupabaseIngredientGapHintRepository } from "./supabase/ingredientGapHintRepository";
export { createSupabaseIngredientGapHintStore } from "./supabase/ingredientGapHintStore";
export { fromIngredientGapHintRow } from "./supabase/ingredientGapHintRow";
export type {
  IngredientGapHintRow,
  IngredientGapHintRowStore,
} from "./supabase/ingredientGapHintRow";

// Supabase-backet EntityImage-repository (bilder for oppskrifter/ingredienser; ADR 0150).
export { SupabaseEntityImageRepository } from "./supabase/entityImageRepository";
export { createSupabaseEntityImageStore } from "./supabase/entityImageStore";
export { fromEntityImageRow, toEntityImageRpcPayload } from "./supabase/entityImageRow";
export type { EntityImageRow, EntityImageRowStore } from "./supabase/entityImageRow";

// Supabase-backet IngredientWelfareSource-repository (redigerbar kildedyr-klassifisering; ADR 0131-speil).
export { SupabaseIngredientWelfareSourceRepository } from "./supabase/ingredientWelfareSourceRepository";
export { createSupabaseIngredientWelfareSourceStore } from "./supabase/ingredientWelfareSourceStore";
export { fromIngredientWelfareSourceRow } from "./supabase/ingredientWelfareSourceRow";
export type {
  IngredientWelfareSourceRow,
  IngredientWelfareSourceRowStore,
} from "./supabase/ingredientWelfareSourceRow";

// Supabase-backet admin-bevis-repository (godkjente kildebelagte EvidenceItem; ADR 0113/0147).
export { SupabaseIngredientAdminEvidenceRepository } from "./supabase/ingredientAdminEvidenceRepository";
export { createSupabaseIngredientAdminEvidenceStore } from "./supabase/ingredientAdminEvidenceStore";
export type {
  IngredientAdminEvidenceRow,
  IngredientAdminEvidenceRowStore,
} from "./supabase/ingredientAdminEvidenceStore";

// Supabase-backet RecipeOverride-repository (admin-redigering, ADR 0132).
export { SupabaseRecipeOverrideRepository } from "./supabase/recipeOverrideRepository";
export { createSupabaseRecipeOverrideStore } from "./supabase/recipeOverrideStore";
export { fromRecipeOverrideRow } from "./supabase/recipeOverrideRow";
export type { RecipeOverrideRow, RecipeOverrideRowStore } from "./supabase/recipeOverrideRow";
export { SupabaseRecipeOverrideAuditRepository } from "./supabase/recipeOverrideAuditRepository";
export { createSupabaseRecipeOverrideAuditStore } from "./supabase/recipeOverrideAuditStore";
export {
  toRecipeOverrideAuditRow,
  fromRecipeOverrideAuditRow,
} from "./supabase/recipeOverrideAuditRow";
export type {
  RecipeOverrideAuditRow,
  RecipeOverrideAuditRowStore,
} from "./supabase/recipeOverrideAuditRow";

// Supabase-backet ProvenanceRun-repository (Fase 8B-2C-ii-a).
export { SupabaseProvenanceRunRepository } from "./supabase/provenanceRunRepository";
export { createSupabaseProvenanceRunStore } from "./supabase/provenanceRunStore";
export {
  toProvenanceRunRow,
  fromProvenanceRunRow,
  toProvenanceRunWrite,
  toAgentStepRow,
  fromAgentStepRow,
  toAgentOutputRow,
  fromAgentOutputRow,
} from "./supabase/provenanceRunRow";
export type {
  ProvenanceRunRow,
  AgentStepRow,
  AgentOutputRow,
  ProvenanceRunWrite,
  ProvenanceRunRowStore,
} from "./supabase/provenanceRunRow";

// Supabase-backet Score-repository (Fase 8B-2C-ii-b). Bruker den delte
// `ProvenanceRunReferenceChecker` for provenanceRunId-eksistenssjekk (se Fase 9B-2A).
export { SupabaseScoreRepository } from "./supabase/scoreRepository";
export { createSupabaseScoreStore } from "./supabase/scoreStore";
export { ScoreRecord, toScoreRow, fromScoreRow } from "./supabase/scoreRow";
export type { ScoreRow, ScoreRowStore } from "./supabase/scoreRow";

// Supabase-backet AttributeProvenance-repository (Fase 8B-2C-ii-c).
export { SupabaseAttributeProvenanceRepository } from "./supabase/attributeProvenanceRepository";
export {
  createSupabaseAttributeProvenanceStore,
  createSupabaseAttributeReferenceChecker,
} from "./supabase/attributeProvenanceStore";
export {
  toAttributeProvenanceRow,
  fromAttributeProvenanceRow,
} from "./supabase/attributeProvenanceRow";
export type {
  AttributeProvenanceRow,
  AttributeProvenanceRowStore,
  AttributeReferenceChecker,
  StoredAttributeProvenance,
} from "./supabase/attributeProvenanceRow";

// Supabase-backet UserRating-repository (brukervurderinger; ADR 0043). Server-side; ingen klientbruk.
export { SupabaseUserRatingRepository } from "./supabase/userRatingRepository";
export { createSupabaseUserRatingStore } from "./supabase/userRatingStore";
export { toUserRatingRow, fromUserRatingRow } from "./supabase/userRatingRow";
export type { UserRatingRow, UserRatingRowStore } from "./supabase/userRatingRow";

// Supabase-backet admin-review-repository for ingrediens-import-køen (ADR 0062). Server-side.
export { SupabaseIngredientReviewDecisionRepository } from "./supabase/ingredientReviewDecisionRepository";
export { createSupabaseIngredientReviewDecisionStore } from "./supabase/ingredientReviewDecisionStore";
export {
  toIngredientReviewDecisionRow,
  fromIngredientReviewDecisionRow,
} from "./supabase/ingredientReviewDecisionRow";
export type {
  IngredientReviewDecisionRow,
  IngredientReviewDecisionRowStore,
} from "./supabase/ingredientReviewDecisionRow";

// Supabase-backet admin-overlegg for å skjule/slette oppskrifter (ADR 0085). Server-side.
export { SupabaseRecipeAdminStateRepository } from "./supabase/recipeAdminStateRepository";
export { createSupabaseRecipeAdminStateStore } from "./supabase/recipeAdminStateStore";
export { toRecipeAdminStateRow, fromRecipeAdminStateRow } from "./supabase/recipeAdminStateRow";
export type { RecipeAdminStateRow, RecipeAdminStateRowStore } from "./supabase/recipeAdminStateRow";

// Supabase-backet IngredientAdminState-repository (ADR 0167): slett-overlegg for katalog-ingredienser.
export { SupabaseIngredientAdminStateRepository } from "./supabase/ingredientAdminStateRepository";
export { createSupabaseIngredientAdminStateStore } from "./supabase/ingredientAdminStateStore";
export {
  toIngredientAdminStateRow,
  fromIngredientAdminStateRow,
} from "./supabase/ingredientAdminStateRow";
export type {
  IngredientAdminStateRow,
  IngredientAdminStateRowStore,
} from "./supabase/ingredientAdminStateRow";

// Supabase-backet admin-review-repository for oppskrifts-import-køen (ADR 0082). Server-side.
export { SupabaseRecipeReviewDecisionRepository } from "./supabase/recipeReviewDecisionRepository";
export { createSupabaseRecipeReviewDecisionStore } from "./supabase/recipeReviewDecisionStore";
export {
  toRecipeReviewDecisionRow,
  fromRecipeReviewDecisionRow,
} from "./supabase/recipeReviewDecisionRow";
export type {
  RecipeReviewDecisionRow,
  RecipeReviewDecisionRowStore,
} from "./supabase/recipeReviewDecisionRow";

// Supabase-backet repository for den generaliserte review-modellen (ADR 0102). Server-side.
// `ReviewIssue` lever som fil-artefakt; admins `ReviewResolution` lagres her.
export { SupabaseReviewResolutionRepository } from "./supabase/reviewResolutionRepository";
export { createSupabaseReviewResolutionStore } from "./supabase/reviewResolutionStore";
export { toReviewResolutionRow, fromReviewResolutionRow } from "./supabase/reviewResolutionRow";
export type { ReviewResolutionRow, ReviewResolutionRowStore } from "./supabase/reviewResolutionRow";

// Append-only audit-logg for review-beslutninger (ADR 0122). Server-side. `review_resolutions` holder
// gjeldende beslutning; denne loggen er det uforanderlige hendelses-sporet ved siden av.
export { SupabaseReviewResolutionAuditRepository } from "./supabase/reviewResolutionAuditRepository";
export { createSupabaseReviewResolutionAuditStore } from "./supabase/reviewResolutionAuditStore";
export {
  toReviewResolutionAuditRow,
  fromReviewResolutionAuditRow,
} from "./supabase/reviewResolutionAuditRow";
export type {
  ReviewResolutionAuditRow,
  ReviewResolutionAuditRowStore,
} from "./supabase/reviewResolutionAuditRow";

// Supabase-backet repository for admin-innsendte oppskriftskandidater (ADR 0110). Server-side.
export { SupabaseRecipeSubmissionRepository } from "./supabase/recipeSubmissionRepository";
export { createSupabaseRecipeSubmissionStore } from "./supabase/recipeSubmissionStore";
export { toRecipeSubmissionRow, fromRecipeSubmissionRow } from "./supabase/recipeSubmissionRow";
export type { RecipeSubmissionRow, RecipeSubmissionRowStore } from "./supabase/recipeSubmissionRow";

// Innlogget brukerlag: favoritter + preferanser (ADR 0046). Server-side; ingen klientbruk.
export { SupabaseFavoriteRepository } from "./supabase/favoriteRepository";
export { createSupabaseFavoriteStore } from "./supabase/favoriteStore";
export { toFavoriteRow, fromFavoriteRow } from "./supabase/favoriteRow";
export type { FavoriteRow, FavoriteRowStore } from "./supabase/favoriteRow";

export { SupabaseUserPreferencesRepository } from "./supabase/userPreferencesRepository";
export { createSupabaseUserPreferencesStore } from "./supabase/userPreferencesStore";
export { toUserPreferencesRow, fromUserPreferencesRow } from "./supabase/userPreferencesRow";
export type { UserPreferencesRow, UserPreferencesRowStore } from "./supabase/userPreferencesRow";

// Innlogget brukerlag: handleliste / planlagte retter (ADR 0086). Server-side; ingen klientbruk.
export { SupabaseShoppingListRepository } from "./supabase/shoppingListRepository";
export { createSupabaseShoppingListStore } from "./supabase/shoppingListStore";
export { toShoppingListRow, fromShoppingListRow } from "./supabase/shoppingListRow";
export type { ShoppingListRow, ShoppingListRowStore } from "./supabase/shoppingListRow";

// Lagringsuavhengig persistens-orchestrator for Matvaretabellen-testimporten (ingen live Supabase).
export {
  persistMatvaretabellenImport,
  MATVARETABELLEN_SOURCE_RECORD_ID,
} from "./import/matvaretabellen";
export type {
  MatvaretabellenImportData,
  MatvaretabellenImportRepositories,
  PersistMatvaretabellenOptions,
  PersistMatvaretabellenResult,
  PersistPhaseResult,
  PersistedEntityKind,
} from "./import/matvaretabellen";

// Persistens-orchestrator for masse-faktatall-belegg fra pipelinen (ADR 0084).
export { persistPipelineMassFacts } from "./import/pipelineMassFacts";
export type {
  PipelineMassFactsData,
  PipelineMassFactsRepositories,
  PersistPipelineMassFactsOptions,
  PersistPipelineMassFactsResult,
} from "./import/pipelineMassFacts";

// «Gjør synlig i katalogen» (ADR 0172): projiser ÉN publisert oppskrift til den live Supabase-
// katalogen umiddelbart, ved å gjenbruke seed-logikken (delt med `seedPublishedCorpus`). Server-side.
export {
  loadPipelineCorpus,
  loadLiveCatalogAllowlist,
  defaultPipelineDir,
  preparePublishedCorpusSeed,
  prepareSinglePublishedRecipeProjection,
  projectPublishedRecipe,
  LIVE_CATALOG_ALLOWLIST_FILE,
} from "./import/publishedCorpusSeed";
export type {
  RawPipelineCorpus,
  PreparedPublishedCorpusSeed,
  PublishedCorpusSeedRepositories,
  ProjectPublishedRecipeStatus,
  ProjectPublishedRecipeOptions,
  ProjectPublishedRecipeResult,
  PrepareSinglePublishedRecipeResult,
} from "./import/publishedCorpusSeed";
export {
  evaluateLiveProjectionGuard,
  buildPublishedCorpusRepositoriesFromClient,
} from "./import/liveProjection";
export type {
  LiveProjectionEnv,
  LiveProjectionMode,
  LiveProjectionDecision,
} from "./import/liveProjection";

// Deterministisk fixture-id → UUID-mapping for dev-seedede data (ADR 0025/0049). App-laget bruker
// denne for å finne lagrings-id-en til en seedet eksempeloppskrift/-ingrediens (f.eks. ved
// vurderinger/favoritter) uten databaseoppslag. Bevisst uten seed-fixturene (devDependencies).
export {
  createFixtureIdToUuidMapper,
  identityIdMapper,
  DEV_SEED_UUID_NAMESPACE,
} from "./import/idMapping";
export type { IdMapper } from "./import/idMapping";

// Versjonerte, uforanderlige prisrader per ingrediens (ADR 0177, pris).
export { SupabaseIngredientPriceSnapshotRepository } from "./supabase/ingredientPriceSnapshotRepository";
export {
  SupabaseIngredientNutritionSnapshotRepository,
  fromIngredientNutritionSnapshotRow,
  type IngredientNutritionSnapshotRow,
  type IngredientNutritionSnapshotRowStore,
} from "./supabase/ingredientNutritionSnapshotRepository";
export {
  createSupabaseVersionedSnapshotStore,
  type VersionedSnapshotNames,
  type VersionedSnapshotRowStore,
} from "./supabase/versionedSnapshotStore";
export { createSupabaseIngredientPriceSnapshotStore } from "./supabase/ingredientPriceSnapshotStore";
export { fromIngredientPriceSnapshotRow } from "./supabase/ingredientPriceSnapshotRow";
export type {
  IngredientPriceSnapshotRow,
  IngredientPriceSnapshotRowStore,
} from "./supabase/ingredientPriceSnapshotRow";
