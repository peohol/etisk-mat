import {
  completeGeneratedSteps,
  deriveRecipeEquipment,
  gatheredEquipment,
  instructionSteps,
  measuredAmount,
  presentIngredientLine,
  fractionText,
  practicalMeasure,
  quantityText,
  adaptExtract,
  availabilityProblems,
  requestedProductProblems,
  type AvailabilityRegister,
  isOftenMeasuredCooked,
  adaptRecipe,
  describeAdaptation,
  stepTextProblems,
  type RecipeAdaptation,
  recipeInstructionTexts,
  describeStepFlow,
  stepFlowProblems,
  withUsableFlow,
  workflowSignals,
  Ingredient,
  ProvenanceRun,
  Recipe,
  RecipeCandidate,
  RecipeEvidenceGatheringResult,
  RejectedCandidate,
  Slug,
  canTransitionCandidate,
  accountForSourceLines,
  crossCheckIngredientQuantities,
  quantitiesNotHighestInRange,
  withSourceOptional,
  withSourceRange,
  quantitiesNotInSource,
  temperaturesNotInCelsius,
  timesAndTemperaturesNotIn,
  withServingsOrigin,
  withSourceTotalTime,
  withoutEstimatedPieceMass,
  withWeightsFromSourceRange,
  withStatedEstimate,
  hasServingRole,
  servingsMismatch,
  sourceServings,
  detectCompositeIngredientReviewIssues,
  detectContainerInconsistencyReviewIssues,
  detectEquipmentReviewIssues,
  detectMissingEnvironmentReviewIssues,
  detectMissingKcalScalingReviewIssues,
  detectMissingNutritionReviewIssues,
  detectMissingPriceReviewIssues,
  detectMissingServingsReviewIssues,
  detectMissingWeightReviewIssues,
  detectUnreviewedPortionsReviewIssues,
  detectMissingWelfareReviewIssues,
  detectPrepCookInconsistencyReviewIssues,
  detectRemovedIngredientInStepsReviewIssues,
  detectRecipeShapeReviewIssues,
  detectUncertainCoatingReviewIssues,
  detectUncertainCookedAmountReviewIssues,
  detectUncertainEdibleWeightReviewIssues,
  undecidedCoatingPosition,
  needsEdibleWeightDecision,
  needsMeasuredFormDecision,
  detectUncertainIngredientMatchReviewIssues,
  detectSuspectedMismatchReviewIssues,
  detectMissingFryingFatReviewIssues,
  detectUnusedIngredientReviewIssues,
  evaluatePublication,
  formatAgentInstructionLines,
  closedGapIngredientIds,
  gapDimensionKey,
  isWelfareRelevant,
  type CompositeIngredientLine,
  type DataCoverageLine,
  type KcalScalingFacts,
  type MissingWeightLine,
  type UncertainIngredientMatchLine,
  type WelfareCoverageLine,
  normalizeSourceUrlKey,
  normalizeTitleKey,
  reviewIssueGateLabel,
  carryOverDismissedWarnings,
  inheritReopenedAt,
  trackIssueLines,
  carryOverRegisteredIssues,
  carryOverReopenedIssues,
  openBlockerIssues,
  shouldRejectForEthics,
  type AttributeProvenance,
  type EvidenceItem,
  type Explanation,
  type ExtractedRecipe,
  type CanonicalizationLineMatch,
  type PublicationDecision,
  type RecipeCandidateStatus,
  type RecipeCanonicalizationResult,
  type RecipeDedupDecision,
  type RecipeIngredient,
  type RecipeStepGenerationResult,
  type StepLine,
  type ReviewAgentInstruction,
  type ReviewIssue,
  type Score,
  type SkepticReview,
  type SourceLineAccounting,
  type SourceRecord,
  type IngredientDataBorrow,
  type IngredientGapDimension,
  type IngredientWelfareSource,
  type WelfareSourceAnimal,
  expandIngredientDataBorrows,
  dropBorrowsFromDeletedLenders,
  unionIngredientDataBorrows,
  unconfirmedLineMatches,
  unionIngredientWelfareSources,
  ingredientIdForCondition,
  stepQuantityProblems,
  findRejectedWithSameContent,
} from "@etisk-mat/domain";
import { validateOrThrow } from "@etisk-mat/validation";
import type {
  CanonicalIngredientCandidate,
  GuidedStepGenerationContext,
  SkepticReviewContext,
  RecipeDedupExistingRecipe,
} from "@etisk-mat/prompts";
import { contentHash, type ModelClient } from "@etisk-mat/agents";
import {
  energyBaseForScaling,
  estimateRecipeNutrientsPerServing,
  findNutrientValue,
  findPricePerGram,
  hasClimateValue,
  hasEnvironmentCoverage,
  isNegligibleMassLine,
  isScorableWelfareEvidence,
  portionNumbersOf,
  recipeScoresV2,
  type RecipeScoresV2Result,
  unresolvedWeightLines,
} from "@etisk-mat/scoring";
import { isApprovedSourceUrl, sourceRecords as registrySourceRecords } from "@etisk-mat/sources";
import {
  INGREDIENT_DATA_BORROWS,
  recipePortionProblems,
  resolveIngredientMassFacts,
} from "@etisk-mat/matvaretabellen";
import { INGREDIENT_WELFARE_SOURCES, welfareEvidenceForSource } from "@etisk-mat/impact";
import {
  assessIngredientReadiness,
  closedGapsInRecipe,
  describeHeldBack,
} from "./ingredientReadiness";
import { canonicalizeRecipeIngredients } from "../workflows/canonicalizeRecipeIngredients";
import { dedupRecipe } from "../workflows/dedupRecipe";
import { extractRecipe } from "../workflows/extractRecipe";
import { generateExplanation } from "../workflows/generateExplanation";
import { generateGuidedSteps } from "../workflows/generateGuidedSteps";
import { runSkepticReview } from "../workflows/skepticReview";
import { standardizeRecipe } from "../workflows/standardizeRecipe";

/**
 * Steg-funksjonene i import-halvdelen av orkestratoren (ADR 0052/0053).
 *
 * Hver funksjon kjører NØYAKTIG ett pipelinesteg mot injiserte porter, håndhever statusmaskinen
 * (`canTransitionCandidate`) og returnerer kandidatens nye tilstand + eventuell `ProvenanceRun`.
 * `runImportPipeline` komponerer dem i prosess (med én ModelClient); pipeline-CLI-en (ADR 0053)
 * kjører dem ett og ett med fil-baserte porter og en ekko-klient, slik at en Claude Code-Routine
 * kan være «modellen» uten API-nøkkel – med samme validering, låser og provenance.
 */

/** Port for å lagre kandidatens tilstand (upsert på id). */
export interface CandidateStorePort {
  save(candidate: RecipeCandidate): Promise<void>;
}

/** Port mot forkastningsarkivet (ADR 0052 steg 11). */
export interface RejectedCandidateStorePort {
  existsByFingerprint(fingerprint: string): Promise<boolean>;
  /** Alle forkastede, så den samme oppskriften kjennes igjen fra en annen side. Valgfri: smale tester har den ikke. */
  list?(): Promise<RejectedCandidate[]>;
  save(rejected: RejectedCandidate): Promise<void>;
}

/** Port mot eksisterende korpus (kandidater + importerte oppskrifter). */
export interface CorpusPort {
  /** Finnes fingeravtrykket fra før (annen kandidat eller importert oppskrift)? */
  hasFingerprint(fingerprint: string): Promise<boolean>;
  /** Sammenligningskandidater for semantisk dedup (navne-/ingrediensoverlapp). */
  findComparableRecipes(
    titleKey: string,
    ingredientLines: string[],
  ): Promise<RecipeDedupExistingRecipe[]>;
  /**
   * Slår opp en (importert/publisert) oppskrift på id – brukt til underoppskrift-utflating (ADR 0120):
   * når en oppskriftslinje refererer en underoppskrift (`subRecipeId`), løses den hit. Valgfri: stores
   * uten oppslaget (smale tester) hopper bare over utflatingen (foreldrelinjen skåres som plassholder).
   */
  getRecipeById?(id: string): Promise<Recipe | undefined>;
  /** Oppskriften som har adressen, også når den er tatt ut av bruk. */
  getRecipeIdBySlug?(slug: string): Promise<string | undefined>;
}

/** Dokumenterte tilpasninger av kilden, slått opp på kandidatens fingeravtrykk (ADR 20270102-vftf). */
export interface AdaptationStorePort {
  forSource(fingerprint: string): Promise<RecipeAdaptation | undefined>;
}

/** Port for registeret over hva som er å få i norske butikker (ADR 20270102-vftf). Uten fila er svaret `undefined`. */
export interface AvailabilityStorePort {
  load(): Promise<AvailabilityRegister | undefined>;
}

/** Port mot ingredienskorpuset (kanoniseringssteget, ADR 0056). */
export interface IngredientStorePort {
  /** Eksisterende kanoniske ingredienser (plattformkorpus + tidligere pipeline-utkast). */
  listCanonical(): Promise<CanonicalIngredientCandidate[]>;
  /** Lagrer et nytt ingrediens-utkast (create_new-avgjørelse). */
  saveDraft(ingredient: Ingredient): Promise<void>;
  /** Full ingrediens-record (plattformkorpus + utkast) – trengs til masse/skåring (ADR 0061). */
  getById(ingredientId: string): Promise<Ingredient | undefined>;
}

/** Port mot godkjent strukturert bevis (fagagent-steget, ADR 0057/0069). */
export interface EvidenceStorePort {
  /**
   * Deterministisk ernæringsbevis (dimensjon health, per_100g) for en kanonisk ingrediens, fra
   * godkjente, strukturerte kilder (v1: Matvaretabellen-snapshoten). Tom liste = ingen dekning.
   * Strukturerte kilder belegges deterministisk – ingen KI – fordi det gir sterkere garanti enn
   * en agent som leser en tabell (ADR 0052 steg 10 / ADR 0057).
   */
  nutritionFor(ingredientId: string): Promise<EvidenceItem[]>;
  /**
   * Deterministisk miljøbevis (dimensjon environment, per_kg/absolute) for en kanonisk ingrediens,
   * fra godkjente, strukturerte kilder (Poore & Nemecek + AGRIBALYSE + DeDuCE, @etisk-mat/impact,
   * ADR 0069). Tom liste = ingen dekning.
   */
  environmentFor(ingredientId: string): Promise<EvidenceItem[]>;
  /**
   * Deterministisk dyrevelferdsbevis (dimensjon welfare, wq_*-enheter, basis absolute) for en ingrediens,
   * fra godkjente, strukturerte kilder via velferdsrubrikker (melkeku/Animalia, @etisk-mat/impact,
   * ADR 0075). Tom liste = ingen dekning (f.eks. planteingredienser).
   */
  welfareFor(ingredientId: string): Promise<EvidenceItem[]>;
  /**
   * Deterministisk prisbevis (dimensjon price, valueUnit `nok`, basis per_100g/per_kg) for en
   * ingrediens, fra godkjente, strukturerte kilder (SSB/Kassalapp, ADR 0071). VALGFRI: en priskilde er
   * ikke alltid koblet på i fil-pipelinen ennå – mangler metoden, hopper `missing_price`-deteksjonen
   * over (ADR 0111). Tom liste = ingen dekning.
   */
  priceFor?(ingredientId: string): Promise<EvidenceItem[]>;
}

/** Masse-faktatall-belegg (bevis + attributt-provenance) for en ingrediens. */
export interface MassFactsBundle {
  evidence: EvidenceItem[];
  attributeProvenance: AttributeProvenance[];
}

/**
 * Port for å PERSISTERE masse-faktatall-belegg (tetthet/standardvekt + kilde) når en ingrediens
 * opprettes i pipelinen (ADR 0082/0083). Valgfri: tester som ikke bryr seg om masse-faktatall kan
 * utelate den, og kanoniseringssteget setter da bare verdiene på utkastet uten å lagre belegget.
 */
export interface MassFactsStorePort {
  /** Lagrer belegg (bevis + attributt-provenance) for en nyopprettet ingrediens. */
  saveDraft(bundle: MassFactsBundle): Promise<void>;
  /** Leser belegget for en ingrediens (bevis + attributt-provenance). */
  listFor(ingredientId: string): Promise<MassFactsBundle>;
}

/** Port for å lagre review-issues (ADR 0102) per kandidat – pipeline-OUTPUT, leses av admin-flaten. */
export interface ReviewIssueStorePort {
  /** Lagrer (erstatter) review-issues for en kandidat. */
  save(candidateId: string, issues: ReviewIssue[]): Promise<void>;
  /** Leser review-issues for en kandidat (tom liste hvis ingen). */
  listFor(candidateId: string): Promise<ReviewIssue[]>;
}

/**
 * Port for å LESE kanoniseringsavgjørelsene (merge-confidence per linje) review-steget bruker til å
 * detektere usikre ingrediens-matcher (ADR 0118). Valgfri: smale tester kan utelate den (da hoppes
 * usikker-match-deteksjonen over). Skrivingen gjør CLI-et (free function), som for skår/bevis.
 */
export interface CanonicalizationStorePort {
  /** Per-linje match-resultatene for en kandidat (tom liste hvis intet artefakt). */
  listFor(candidateId: string): Promise<CanonicalizationLineMatch[]>;
}

export interface DataBorrowStorePort {
  /** Alle redigerbare datalån (ADR 0131), f.eks. fra `SupabaseIngredientDataBorrowRepository`. */
  list(): Promise<IngredientDataBorrow[]>;
  /** Ingredienser redaktøren har slettet; lån fra dem gjelder ikke. */
  deletedLenderIds?: ReadonlySet<string>;
}

export interface WelfareSourceStorePort {
  /**
   * Alle redigerbare kildedyr-klassifiseringer (ADR 0131-speil), f.eks. fra
   * `SupabaseIngredientWelfareSourceRepository`.
   */
  list(): Promise<IngredientWelfareSource[]>;
}

/**
 * Port for å LESE admin-beskjedene til neste kjøring (ADR 0160): fritekst-veiledning admin la igjen
 * på review-beslutningene, materialisert av `apply-review-issues` som `instructions/<candidateId>.json`.
 * Valgfri: smale tester kan utelate den (da flettes ingen beskjeder inn i promptene).
 */
export interface AdminInstructionsStorePort {
  /** Beskjedene for en kandidat (tom liste hvis ingen artefakt). */
  listFor(candidateId: string): Promise<ReviewAgentInstruction[]>;
}

/** Portene + injiserbar klokke/id-generator (modellklienten holdes utenfor – den er per steg). */
export interface PipelineStores {
  candidates: CandidateStorePort;
  rejected: RejectedCandidateStorePort;
  corpus: CorpusPort;
  ingredients: IngredientStorePort;
  evidence: EvidenceStorePort;
  /** Persistering av masse-faktatall-belegg (valgfri; settes av fil-storen, utelates i smale tester). */
  massFacts?: MassFactsStorePort;
  /** Persistering av review-issues (valgfri; settes av fil-storen, utelates i smale tester). */
  reviewIssues?: ReviewIssueStorePort;
  /** Lesing av kanoniseringsavgjørelser for usikker-match-deteksjon (valgfri; settes av fil-storen). */
  canonicalizations?: CanonicalizationStorePort;
  /** Tilpasninger til norske varer. Valgfri: uten porten følges kilden som den er. */
  adaptations?: AdaptationStorePort;
  /** Registeret over tilgjengelighet. Valgfri: uten det vurderes ikke om varene er å få. */
  availability?: AvailabilityStorePort;
  /**
   * Lesing av redigerbare datalån fra DB (ADR 0131; valgfri). Når satt, union-es DB-lånene over
   * kode-seedet (DB vinner) i skåringen; utelatt ⇒ kun seed-registeret (uendret atferd). Filpipelinen
   * setter den ikke (ingen Supabase i worker ennå), så seed-stien er default.
   */
  dataBorrows?: DataBorrowStorePort;
  /**
   * Lesing av redigerbare kildedyr-klassifiseringer fra DB (ADR 0131-speil; valgfri). Når satt, union-es
   * DB-klassifiseringene over kode-seedet (`INGREDIENT_WELFARE_SOURCES`, DB vinner per ingrediens) i
   * skåringen, så et admin-redigert kildedyr slår ut i velferds-/etikkskåren; utelatt ⇒ kun seed-registeret
   * (uendret atferd). Filpipelinen setter den ikke (ingen Supabase i worker ennå), så seed-stien er default.
   * Velferdstallene er fortsatt deterministiske (prinsipp 9); kildedyret velger kun rubrikk.
   */
  welfareSources?: WelfareSourceStorePort;
  /**
   * Datahull som er godkjent som «ikke aktuelt» (ADR 0178), som `gapDimensionKey(ingrediens, område)`.
   * De holder ikke oppskriften tilbake, meldes ikke som mangel og teller som dekket i energigrunnlaget
   * (#884). Endrer aldri skårene.
   */
  closedGaps?: ReadonlySet<string>;
  /** Lesing av admin-beskjeder til neste kjøring (ADR 0160; valgfri – settes av fil-storen). */
  adminInstructions?: AdminInstructionsStorePort;
  /** Teksten i utkastet fremgangsmåten sist ble hentet fra (ADR 20261229-st09). Uten utkast skriver agenten den. */
  usedStepDraft?: (candidateId: string) => Promise<readonly string[] | undefined>;
  /** Kontrollens funn om arbeidsflyten, som stegene skrives på nytt etter, høyst én gang (ADR 20261231-h4rj). */
  stepRevision?: StepRevisionStorePort;
  /** Kilderegisteret stegene slår opp i. Default: det delte registeret (@etisk-mat/sources);
   *  overstyres kun i tester (fixtures skal ikke inn i det reelle registeret). */
  sourceRecords?: SourceRecord[];
  now?: () => Date;
  createId?: () => string;
}

/** Det forrige forsøket på stegene, og hva kontrollen fant at var tungvint med det. */
export interface StepRevision {
  previousSteps: string[];
  findings: string[];
}

export interface StepRevisionStorePort {
  load: (candidateId: string) => Promise<StepRevision | undefined>;
  save: (candidateId: string, revision: StepRevision) => Promise<void>;
}

export interface StepResult<TData = undefined> {
  /** Kandidatens nye, lagrede tilstand. */
  candidate: RecipeCandidate;
  /** Modellkjøringen steget gjorde (mangler for det deterministiske forfilteret). */
  run?: ProvenanceRun;
  /**
   * advanced = neste status; rejected = arkivert + rejected; halted = står i ro med lastError;
   * returned = tilbake til et tidligere steg, som skal gjøres på nytt.
   */
  outcome: "advanced" | "rejected" | "halted" | "returned";
  data?: TData;
}

function nowOf(stores: PipelineStores): () => Date {
  return stores.now ?? (() => new Date());
}

/** Slår opp kandidatens kilde i registeret (injisert i test, ellers det delte registeret). */
export function sourceRecordOf(
  stores: Pick<PipelineStores, "sourceRecords">,
  sourceRecordId: string,
): SourceRecord | undefined {
  return (stores.sourceRecords ?? registrySourceRecords).find(
    (record) => record.id === sourceRecordId,
  );
}

/** Hostnavn uten ledende «www.» – for domenesammenligning mot registeret. */
function comparableHost(url: string): string | undefined {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return undefined;
  }
}

/**
 * Deterministisk kildepolicy-sjekk for oppskriftsimport (ADR 0051/0055): kilden må finnes i
 * registeret og være `approved` + `allowedUse: full` + godkjent for `recipe`, `manual` må være
 * tillatt hentemetode (fil-innboksen ER manuell registrering, ADR 0053), og kandidatens URL må
 * ligge på samme domene som registeroppføringen. Returnerer `null` når alt er i orden, ellers
 * en forklarende feiltekst (brukes til å avvise/stoppe FØR noe arbeid gjøres).
 */
export function recipeImportPolicyViolation(
  record: SourceRecord | undefined,
  input: { sourceRecordId: string; sourceUrl: string },
): string | null {
  if (!record) {
    return `Kilden «${input.sourceRecordId}» finnes ikke i kilderegisteret (@etisk-mat/sources).`;
  }
  if (record.approvalStatus !== "approved") {
    return `Kilden «${record.id}» er ikke godkjent (approvalStatus: ${record.approvalStatus}).`;
  }
  if (record.allowedUse !== "full") {
    return `Kilden «${record.id}» tillater ikke full bruk (allowedUse: ${record.allowedUse}).`;
  }
  if (!record.allowedForDimensions.includes("recipe")) {
    return `Kilden «${record.id}» er ikke godkjent for dimensjonen «recipe» (godkjent: ${record.allowedForDimensions.join(", ") || "ingen"}).`;
  }
  if (!record.retrievalMethodsAllowed.includes("manual")) {
    return `Kilden «${record.id}» tillater ikke manuell henting (retrievalMethodsAllowed: ${record.retrievalMethodsAllowed.join(", ") || "ingen"}); fil-innboksen er manuell registrering (ADR 0053).`;
  }
  const inputHost = comparableHost(input.sourceUrl);
  const recordHost = record.url ? comparableHost(record.url) : undefined;
  if (recordHost !== undefined && inputHost !== recordHost) {
    return `Kilde-URL-en (${input.sourceUrl}) ligger ikke på registeroppføringens domene (${record.url}).`;
  }
  return null;
}

/**
 * Pakker modellklienten slik at de MEKANISKE provenance-feltene i standardiseringssvaret settes
 * deterministisk (ADR 0055): `source` bygges alltid fra kandidaten + kilderegisteret, og
 * `createdAt`/`updatedAt` settes alltid til pipelinens klokke – aldri av modellen (Codex P2:
 * modell-leverte tidsstempler skal heller ikke overleve). En oppskrift som leses på nytt fra kilden, beholder
 * id, adresse og opprettelsestid, så lenker og koblinger til den består. Resten av svaret beholdes uendret,
 * og valideres som før mot Recipe-skjemaet i runAgent. Svar som ikke er parsbar JSON passerer
 * urørt (runAgent gir da needs_review med JSON-feilen).
 */
function withDeterministicProvenance(
  client: ModelClient,
  context: {
    candidate: Pick<
      RecipeCandidate,
      "id" | "sourceRecordId" | "sourceUrl" | "sourceTitle" | "discoveredAt" | "sourceRefetchedAt"
    >;
    /** Oppskriften kandidaten alt har, når kilden er hentet på nytt. */
    existing?: Pick<Recipe, "id" | "slug" | "createdAt" | "categories">;
    record: SourceRecord;
    extractTitle: string;
    now: () => Date;
  },
): ModelClient {
  return {
    generate: async (request) => {
      const response = await client.generate(request);
      let parsed: unknown;
      try {
        parsed = JSON.parse(response.text) as unknown;
      } catch {
        return response;
      }
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return response;
      const value = parsed as Record<string, unknown>;
      const { existing } = context;
      const recipeId =
        existing?.id ??
        (typeof value.id === "string" && value.id.length > 0 ? value.id : context.candidate.id);
      const timestamp = context.now().toISOString();
      const next = {
        ...value,
        ...(existing ? { id: existing.id, slug: existing.slug } : {}),
        // Kategoriene som alt er vurdert, gjelder også når kilden hentes på nytt (#825).
        ...(existing && hasServingRole(existing) ? { categories: existing.categories } : {}),
        source: {
          id: `srcmeta-${recipeId.replace(/^recipe-/, "")}`,
          sourceRecordId: context.candidate.sourceRecordId,
          sourceType: context.record.sourceType,
          title: context.candidate.sourceTitle ?? context.extractTitle,
          url: context.candidate.sourceUrl,
          retrievedAt: context.candidate.sourceRefetchedAt ?? context.candidate.discoveredAt,
          retrievalMethod: "manual",
          reliabilityTier: context.record.reliabilityTier,
          ...(context.record.publisher ? { publisher: context.record.publisher } : {}),
          ...(context.record.license ? { license: context.record.license } : {}),
        },
        createdAt: existing?.createdAt ?? timestamp,
        updatedAt: timestamp,
      };
      return { ...response, text: JSON.stringify(next) };
    },
  };
}

function createIdOf(stores: PipelineStores): () => string {
  return stores.createId ?? (() => crypto.randomUUID());
}

function parseCandidate(value: unknown): RecipeCandidate {
  return validateOrThrow(RecipeCandidate, value, "RecipeCandidate");
}

/** Flytter kandidaten til neste status – statusmaskinen håndheves ved hver overgang. */
export async function advanceCandidate(
  candidate: RecipeCandidate,
  to: RecipeCandidateStatus,
  changes: Partial<RecipeCandidate>,
  stores: PipelineStores,
): Promise<RecipeCandidate> {
  if (!canTransitionCandidate(candidate.status, to)) {
    throw new Error(
      `Ulovlig statusovergang ${candidate.status} → ${to} (programmeringsfeil i orkestratoren).`,
    );
  }
  // En vellykket overgang nullstiller gammel lastError (fra et tidligere stoppet forsøk),
  // med mindre kalleren eksplisitt setter en ny.
  const { lastError: _staleError, keepsCatalogPlacement, ...rest } = candidate;
  const changedAt = nowOf(stores)().toISOString();
  const next = parseCandidate({
    ...rest,
    // Gjelder til kjøringen er ferdig, også når oppskriften blir holdt tilbake underveis.
    ...(keepsCatalogPlacement && to !== "published" ? { keepsCatalogPlacement } : {}),
    // Fra nå av lages en ny versjon, og det som ble besluttet om den forrige, gjelder ikke den (#794).
    ...(candidate.status === "published" && to !== "rejected"
      ? { reworkStartedAt: changedAt }
      : {}),
    ...changes,
    status: to,
    statusChangedAt: changedAt,
  });
  await stores.candidates.save(next);
  return next;
}

/** Stopper kandidaten i gjeldende status med feilbeskrivelse (manuell oppfølging / nytt forsøk). */
export async function haltCandidate(
  candidate: RecipeCandidate,
  error: string,
  stores: PipelineStores,
): Promise<RecipeCandidate> {
  const next = parseCandidate({ ...candidate, lastError: error });
  await stores.candidates.save(next);
  return next;
}

/** Å forkaste er endelig, så en oppskrift vi alt har, forkastes ikke fordi kildesiden er endret. */
const KEEPS_CURRENT_VERSION =
  "Oppskriften forkastes ikke: versjonen vi har, blir stående til dette er avklart.";

/**
 * Problem-id-er bygger på kandidat og linjenummer, så en ny kildetekst kan gi en gammel id til en annen
 * linje. Problemene merkes derfor som åpnet på nytt da kilden ble hentet: løsninger fra før det gjelder ikke.
 */
function openedAfterRefetch(
  candidate: Pick<RecipeCandidate, "sourceRefetchedAt">,
  issues: ReviewIssue[],
): ReviewIssue[] {
  const { sourceRefetchedAt } = candidate;
  if (sourceRefetchedAt === undefined) return issues;
  return issues.map((issue) => ({
    ...issue,
    context: { ...issue.context, reopenedAt: sourceRefetchedAt },
  }));
}

/** Problemene kjøringen fant, og fra forrige liste de registrerte (#881) og de som er åpnet på nytt (#924). */
async function withRegisteredIssues(
  candidate: Pick<RecipeCandidate, "id" | "sourceRefetchedAt">,
  recipe: Pick<Recipe, "ingredients">,
  detected: readonly ReviewIssue[],
  reviewIssues: ReviewIssueStorePort,
): Promise<ReviewIssue[]> {
  const previous = await reviewIssues.listFor(candidate.id);
  const { sourceRefetchedAt } = candidate;
  const tracked = trackIssueLines(detected, previous, recipe.ingredients);
  return [
    ...inheritReopenedAt(carryOverDismissedWarnings(tracked, previous), previous),
    ...carryOverRegisteredIssues(previous, recipe.ingredients, sourceRefetchedAt),
    ...carryOverReopenedIssues(previous, detected, recipe.ingredients, sourceRefetchedAt),
  ];
}

/** Den faste kildebeskrivelsen standardiseringssteget bruker (provenance i utdata). */
export function standardizeSourceDescription(
  candidate: Pick<RecipeCandidate, "sourceRecordId" | "sourceUrl">,
): string {
  return `Hentet fra godkjent kilde (SourceRecord ${candidate.sourceRecordId}): ${candidate.sourceUrl}`;
}

/** Oppretter og lagrer en ny kandidat i status `fetched`. */
export async function startCandidate(
  input: {
    sourceRecordId: string;
    sourceUrl: string;
    sourceTitle?: string;
    submissionId?: string;
  },
  stores: PipelineStores,
): Promise<RecipeCandidate> {
  const timestamp = nowOf(stores)().toISOString();
  const candidate = parseCandidate({
    id: createIdOf(stores)(),
    status: "fetched",
    sourceRecordId: input.sourceRecordId,
    sourceUrl: input.sourceUrl,
    fingerprint: normalizeSourceUrlKey(input.sourceUrl),
    ...(input.sourceTitle ? { sourceTitle: input.sourceTitle } : {}),
    ...(input.submissionId ? { submissionId: input.submissionId } : {}),
    provenanceRunIds: [],
    discoveredAt: timestamp,
    statusChangedAt: timestamp,
  });
  await stores.candidates.save(candidate);
  return candidate;
}

/** Steg 3: deterministisk dedup-forfilter (samme kildeside sett før?). Ingen modellkall. */
export async function runPrefilterStep(
  candidate: RecipeCandidate,
  stores: PipelineStores,
): Promise<StepResult> {
  const seenBefore =
    (await stores.rejected.existsByFingerprint(candidate.fingerprint)) ||
    (await stores.corpus.hasFingerprint(candidate.fingerprint));
  if (seenBefore) {
    await stores.rejected.save(
      validateOrThrow(
        RejectedCandidate,
        {
          id: createIdOf(stores)(),
          candidateId: candidate.id,
          fingerprint: candidate.fingerprint,
          sourceUrl: candidate.sourceUrl,
          reason: "duplicate_prefilter",
          rejectedAt: nowOf(stores)().toISOString(),
        },
        "RejectedCandidate",
      ),
    );
    return {
      candidate: await advanceCandidate(candidate, "rejected", {}, stores),
      outcome: "rejected",
    };
  }
  return {
    candidate: await advanceCandidate(candidate, "prefiltered", {}, stores),
    outcome: "advanced",
  };
}

/** Steg 4: ekstraksjon (kilde-tro fakta, kildespråk). */
export async function runExtractStep(
  candidate: RecipeCandidate,
  rawSourceContent: string,
  client: ModelClient,
  stores: PipelineStores,
): Promise<StepResult<ExtractedRecipe> & { sourceExtract?: ExtractedRecipe }> {
  const extraction = await extractRecipe(
    { rawSourceContent, sourceUrl: candidate.sourceUrl },
    client,
  );
  // Nødutgang (ADR 0134): råkilden er ikke en komplett oppskrift. Forkast kandidaten rent og arkivér
  // den (samme mønster som dedup-forkastning) – ikke stå fast på en valideringsfeil og 3 nytteløse
  // forsøk. Fingeravtrykket i arkivet hindrer at samme side tas inn igjen senere.
  if (extraction.noRecipe) {
    if (candidate.sourceRefetchedAt !== undefined) {
      const halted = await haltCandidate(
        candidate,
        `Den nye kildesiden er ikke en komplett oppskrift: ${extraction.noRecipe.message} ${KEEPS_CURRENT_VERSION}`,
        stores,
      );
      return { candidate: halted, run: extraction.run, outcome: "halted" };
    }
    await stores.rejected.save(
      validateOrThrow(
        RejectedCandidate,
        {
          id: createIdOf(stores)(),
          candidateId: candidate.id,
          fingerprint: candidate.fingerprint,
          sourceUrl: candidate.sourceUrl,
          reason: "not_a_recipe",
          notes: extraction.noRecipe.message,
          rejectedAt: nowOf(stores)().toISOString(),
        },
        "RejectedCandidate",
      ),
    );
    const rejected = await advanceCandidate(
      candidate,
      "rejected",
      { provenanceRunIds: [...candidate.provenanceRunIds, extraction.run.id] },
      stores,
    );
    return { candidate: rejected, run: extraction.run, outcome: "rejected" };
  }
  if (!extraction.data) {
    const halted = await haltCandidate(
      candidate,
      extraction.run.errors.join("; ") || "Ekstraksjon validerte ikke.",
      stores,
    );
    return { candidate: halted, run: extraction.run, outcome: "halted" };
  }
  // Har siden en dokumentert tilpasning, er den tilpassede retten oppskriften alle de neste stegene bygger på.
  const adaptation = await stores.adaptations?.forSource(candidate.fingerprint);
  const adapted = adaptation
    ? adaptSource(extraction.data, adaptation, rawSourceContent)
    : { extract: extraction.data };
  if ("problems" in adapted) {
    const halted = await haltCandidate(
      candidate,
      `Tilpasningen passer ikke med kilden: ${adapted.problems.join(" ")}`,
      stores,
    );
    return { candidate: halted, run: extraction.run, outcome: "halted" };
  }
  // En oppskrift vi har forkastet, kommer ikke inn igjen under et annet navn eller fra en annen side. En ferdig
  // oppskrift som leses på nytt, er alt vurdert.
  const rejectedBefore =
    candidate.sourceRefetchedAt === undefined ? ((await stores.rejected.list?.()) ?? []) : [];
  const sameContent =
    findRejectedWithSameContent(extraction.data.ingredientLines, rejectedBefore) ??
    findRejectedWithSameContent(adapted.extract.ingredientLines, rejectedBefore);
  if (sameContent) {
    await stores.rejected.save(
      validateOrThrow(
        RejectedCandidate,
        {
          id: createIdOf(stores)(),
          candidateId: candidate.id,
          fingerprint: candidate.fingerprint,
          sourceUrl: candidate.sourceUrl,
          reason: "previously_rejected",
          notes: `Samme oppskrift som ${sameContent.sourceUrl ?? sameContent.fingerprint}, som er forkastet: ${sameContent.notes ?? sameContent.reason}`,
          rejectedAt: nowOf(stores)().toISOString(),
        },
        "RejectedCandidate",
      ),
    );
    return {
      candidate: await advanceCandidate(
        candidate,
        "rejected",
        { provenanceRunIds: [...candidate.provenanceRunIds, extraction.run.id] },
        stores,
      ),
      run: extraction.run,
      outcome: "rejected",
      data: extraction.data,
    };
  }
  const unavailable = await requestedButUnavailable(
    candidate,
    extraction.data,
    adapted.extract,
    stores,
  );
  if (unavailable !== undefined) {
    const halted = await haltCandidate(candidate, unavailable, stores);
    return { candidate: halted, run: extraction.run, outcome: "halted" };
  }
  const advanced = await advanceCandidate(
    candidate,
    "extracted",
    {
      provenanceRunIds: [...candidate.provenanceRunIds, extraction.run.id],
      sourceTitle: candidate.sourceTitle ?? extraction.data.title,
      sourceLanguage: extraction.data.language,
    },
    stores,
  );
  return {
    candidate: advanced,
    run: extraction.run,
    outcome: "advanced",
    data: adapted.extract,
    ...(adaptation ? { sourceExtract: extraction.data } : {}),
  };
}

/** Starten på meldingen når en oppskrift stopper fordi en vare ikke er lett å få, eller ikke er vurdert. */
export const AVAILABILITY_STOP = "Tilgjengelighet:";

/** Venter oppskriften på en vurdering eller en tilpasning av en vare? Da hjelper det ikke å svare på nytt. */
export const waitsForAvailability = ({ lastError }: Pick<RecipeCandidate, "lastError">): boolean =>
  lastError?.includes(AVAILABILITY_STOP) ?? false;

type Versions = Pick<RecipeCandidate, "reworkStartedAt" | "sourceRefetchedAt">;

/** Regnes en ferdig oppskrift bare ut på nytt? Er kilden hentet på nytt, kan den ha andre varer. */
const isOnlyRecalculated = ({ reworkStartedAt, sourceRefetchedAt }: Versions): boolean =>
  reworkStartedAt !== undefined &&
  (sourceRefetchedAt === undefined || Date.parse(sourceRefetchedAt) < Date.parse(reworkStartedAt));

/** Registeret, når varene ikke er vurdert før. En ny utregning skal ikke stoppe en ferdig oppskrift. */
async function availabilityOfNew(
  candidate: Versions,
  stores: PipelineStores,
): Promise<{ register: AvailabilityRegister; nameById: Map<string, string> } | undefined> {
  const register = isOnlyRecalculated(candidate) ? undefined : await stores.availability?.load();
  return (
    register && {
      register,
      nameById: new Map(
        (await stores.ingredients.listCanonical()).map(({ id, canonicalName }) => [
          id,
          canonicalName,
        ]),
      ),
    }
  );
}

/**
 * Den tidlige kontrollen: varer kilden uttrykkelig ber om, og som er nødvendige for retten. Linjer en tilpasning har byttet,
 * er alt avgjort. Svaret er meldingen oppskriften stopper med.
 */
async function requestedButUnavailable(
  candidate: RecipeCandidate,
  { products, ingredientLines }: ExtractedRecipe,
  adapted: Pick<ExtractedRecipe, "ingredientLines">,
  stores: PipelineStores,
): Promise<string | undefined> {
  const known = await availabilityOfNew(candidate, stores);
  if (!known) return undefined;
  if (!products)
    return 'Ekstraktet mangler "products". Bruk [] når kilden ikke ber om noe bestemt.';
  const invented = products.filter(({ line }) => !ingredientLines.includes(line));
  if (invented.length > 0)
    return invented
      .map(({ line }) => `"products" viser til «${line}», som ikke er en av linjene.`)
      .join(" ");
  const problems = requestedProductProblems(
    products.filter(({ line }) => adapted.ingredientLines.includes(line)),
    known.register,
    known.nameById,
  );
  return problems.length > 0 ? `${AVAILABILITY_STOP} ${problems.join(" ")}` : undefined;
}

/** Varene i en ny oppskrift som ikke er lette å få, eller ikke er vurdert, når ingrediensene er koblet. */
export async function unavailableIngredients(
  candidate: RecipeCandidate,
  { ingredients }: Pick<Recipe, "ingredients">,
  stores: PipelineStores,
): Promise<string[]> {
  const known = await availabilityOfNew(candidate, stores);
  if (!known) return [];
  const lines = ingredients
    .filter(({ subRecipeId }) => subRecipeId === undefined)
    .map(({ ingredientId, condition, optional }) => ({
      ingredientId,
      name: known.nameById.get(ingredientId) ?? ingredientId,
      condition,
      optional,
    }));
  return availabilityProblems(lines, known.register);
}

/** Den tilpassede uthentingen, eller alt som må rettes i tilpasningen. */
export function adaptSource(
  extract: ExtractedRecipe,
  adaptation: RecipeAdaptation,
  source: string,
  names: readonly string[] = adaptation.changes.flatMap(({ lines }) =>
    lines.map(({ name }) => name),
  ),
): { extract: ExtractedRecipe } | { problems: string[] } {
  const { steps = [], stepsReason = "" } = adaptation;
  const problems = stepTextProblems(steps, {
    source,
    extractedTexts: [...extract.steps, ...extract.ingredientLines, stepsReason],
    names,
  });
  const adapted = adaptExtract(extract, adaptation);
  return "problems" in adapted
    ? { problems: [...adapted.problems, ...problems] }
    : problems.length > 0
      ? { problems }
      : adapted;
}

/** Det i tilpasningen som må rettes uansett hvilken oppskrift den gjelder: varene, om de er å få, hvordan de er målt, og kildene. */
export async function adaptationBasisProblems(
  { changes }: RecipeAdaptation,
  { ingredients, availability }: Pick<PipelineStores, "ingredients" | "availability">,
  /** Ingredienser som blir opprettet, og som derfor ikke finnes ennå i en prøvekjøring. */
  upcoming: ReadonlySet<string> = new Set(),
): Promise<string[]> {
  const problems = changes.flatMap(({ sourceUrl }) =>
    sourceUrl === undefined || isApprovedSourceUrl(sourceUrl)
      ? []
      : [`${sourceUrl} er ikke en godkjent kilde i kilderegisteret.`],
  );
  for (const line of changes.flatMap(({ lines }) => lines)) {
    const { ingredientId, name, quantity, measuredAs } = line;
    const ingredient = await ingredients.getById(ingredientId);
    if (!ingredient && !upcoming.has(ingredientId))
      problems.push(
        `${ingredientId} finnes ikke. Skriv den i newIngredients, og kjør «pnpm pipeline adapt».`,
      );
    // Kokt ris som leses som tørr, blir over tre ganger så mye mat. Derfor skal det alltid stå, uansett ordlyd.
    else if (
      ingredient &&
      quantity !== undefined &&
      measuredAs === undefined &&
      (ingredient.cookedForm !== undefined ||
        (ingredient.category === "korn" &&
          isOftenMeasuredCooked(`${name} ${ingredient.canonicalName}`)))
    )
      problems.push(
        `«${name}»: skriv measuredAs, «dry» når mengden er målt tørr, og «cooked» når den er målt kokt.`,
      );
  }
  // Varen vi bytter til, må selv være lett å få.
  const register = await availability?.load();
  if (register) {
    const replacements = changes.flatMap(({ lines }) => lines);
    problems.push(...availabilityProblems(replacements, register));
  }
  return [...new Set(problems)];
}

/** Feilmelding agenten kan rette svaret sitt etter, eller `null` når alle kildelinjene er gjort rede for. */
function describeSourceLineAccounting(accounting: SourceLineAccounting): string | null {
  const quote = (lines: readonly string[]) => lines.map((line) => `«${line}»`).join(", ");
  const problems = [
    accounting.unknown.length > 0
      ? `"sourceLines" må være ordrett lik en linje i ekstraktets ingredientLines; dette er det ikke: ${quote(accounting.unknown)}.`
      : null,
    accounting.missing.length > 0
      ? `Kilden oppgir en mengde for ${quote(accounting.missing)}, men ingen ingredienslinje viser til kildelinjen i "sourceLines". Legg til linjen, eller koble den.`
      : null,
    accounting.lost.length > 0
      ? `Kilden oppgir en mengde for ${quote(accounting.lost)}, men linjen står uten mengde. Regn målet om (cups, oz m.m.) eller bruk "stk" med "countedUnit".`
      : null,
  ].filter((problem) => problem !== null);
  return problems.length > 0
    ? `Kildemengder er ikke gjort rede for (ADR 0101). ${problems.join(" ")}`
    : null;
}

/**
 * Feilmelding når oppskriften har mengder, tider eller grader kilden ikke oppgir (#689), eller grader som
 * ikke er i celsius, ellers `null`.
 */
function describeInventedNumbers(
  recipe: Recipe,
  ingredients: Recipe["ingredients"],
  extract: ExtractedRecipe,
): string | null {
  const quantities = [...quantitiesNotInSource(ingredients, extract.steps).values()];
  const steps = [...recipe.steps, ...recipe.preparationSteps, ...recipe.cookingSteps];
  const times = timesAndTemperaturesNotIn(
    steps,
    [...extract.steps, ...extract.ingredientLines],
    [extract.steps],
  );
  const foreignScales = temperaturesNotInCelsius(steps);
  const problems = [
    quantities.length > 0
      ? `${quantities.join(" ")} Bruk kildens mengde og mål (antall som "stk"), eller "unspecifiedQuantity" når kilden ikke oppgir noen.`
      : null,
    times.length > 0
      ? `Trinnene oppgir ${[...new Set(times)].map((time) => `«${time}»`).join(", ")}, men det står ikke i kildens trinn. Bruk kildens tid og temperatur, eller skriv trinnet uten tall.`
      : null,
    foreignScales.length > 0
      ? `Trinnene oppgir ${[...new Set(foreignScales)].map((text) => `«${text}»`).join(", ")}. Regn om til celsius (gas mark 4 = 350 °F = 180 °C).`
      : null,
  ].filter((problem) => problem !== null);
  return problems.length > 0
    ? `Tall som ikke stemmer med kilden (#689). ${problems.join(" ")}`
    : null;
}

const MISSING_SERVING_ROLE =
  'Oppskriften mangler serveringsrolle (#825). Sett minst én id i "categories.servingRoles".';

/** Steg 5 (+6): standardisering til bokmål/stilguide – fyller også parser-feltene (v1). */
export async function runStandardizeStep(
  candidate: RecipeCandidate,
  extract: ExtractedRecipe,
  client: ModelClient,
  stores: PipelineStores,
): Promise<StepResult<Recipe>> {
  // Kildepolicy-gate (defense-in-depth; CLI-en sjekker også ved start) + deterministisk
  // provenance: source-blokken bygges av pipelinen, aldri av modellen (ADR 0055).
  const record = sourceRecordOf(stores, candidate.sourceRecordId);
  const violation = recipeImportPolicyViolation(record, candidate);
  if (violation !== null || record === undefined) {
    const halted = await haltCandidate(candidate, violation ?? "Ukjent kilde.", stores);
    return { candidate: halted, outcome: "halted" };
  }
  const existing =
    candidate.recipeId === undefined
      ? undefined
      : await stores.corpus.getRecipeById?.(candidate.recipeId);
  const standardization = await standardizeRecipe(
    {
      // Oppgir kilden et intervall av porsjoner, får modellen antallet koden regner med (#674).
      rawRecipeText: JSON.stringify({ ...extract, servings: sourceServings(extract)?.servings }),
      sourceDescription: standardizeSourceDescription(candidate),
    },
    withDeterministicProvenance(client, {
      candidate,
      ...(existing ? { existing } : {}),
      record,
      extractTitle: extract.title,
      now: nowOf(stores),
    }),
  );
  if (!standardization.data) {
    const halted = await haltCandidate(
      candidate,
      standardization.run.errors.join("; ") || "Standardisering validerte ikke.",
      stores,
    );
    return { candidate: halted, run: standardization.run, outcome: "halted" };
  }
  // En id som alt er i bruk, ville overskrevet den andre oppskriften. Med en brukt adresse (`slug`) blir den nye skjult når
  // den gamle er tatt ut, og kan ikke lagres ved siden av den i databasen.
  const { id, slug } = standardization.data;
  const idTaken =
    candidate.recipeId === undefined && (await stores.corpus.getRecipeById?.(id)) !== undefined;
  const slugOwner = await stores.corpus.getRecipeIdBySlug?.(slug);
  if (idTaken || (slugOwner !== undefined && slugOwner !== id)) {
    const halted = await haltCandidate(
      candidate,
      `${idTaken ? `Id-en ${id}` : `Adressen (slug) «${slug}»`} er brukt av en annen oppskrift. Gi retten en mer beskrivende tittel, og bruk den i "id", "slug" og "title".`,
      stores,
    );
    return { candidate: halted, run: standardization.run, outcome: "halted" };
  }
  if (!hasServingRole(standardization.data)) {
    const halted = await haltCandidate(candidate, MISSING_SERVING_ROLE, stores);
    return { candidate: halted, run: standardization.run, outcome: "halted" };
  }
  const wrongServings = servingsMismatch(extract, standardization.data);
  if (wrongServings !== null) {
    const halted = await haltCandidate(candidate, wrongServings, stores);
    return { candidate: halted, run: standardization.run, outcome: "halted" };
  }
  // Vekten av et stykke eller en del kommer fra kildebelagte fakta, aldri fra modellen (#674).
  const ingredients = standardization.data.ingredients.map(withoutEstimatedPieceMass);
  // Oppgir kilden et intervall, gjelder høyeste verdi (#616). Først, så
  // meldingen forklarer regelen og oppgir riktig verdi.
  const notHighest = [...quantitiesNotHighestInRange(ingredients).values()];
  if (notHighest.length > 0) {
    const detail = notHighest.map((line) => line.explanation).join(" ");
    const halted = await haltCandidate(candidate, `Mengdeintervall (ADR 0101): ${detail}`, stores);
    return { candidate: halted, run: standardization.run, outcome: "halted" };
  }
  // Deterministisk mengde-kryssjekk (ADR 0101): re-parse kildens masse-/volummengder med ren kode
  // og stopp til review hvis et eksplisitt oppgitt tall ikke gjenfinnes i utkastet (mulig feilavlest
  // tall fra LLM-en). Konservativ – hopper over tellinger og ukjente enheter.
  const mismatches = crossCheckIngredientQuantities(extract.ingredientLines, ingredients);
  if (mismatches.length > 0) {
    const detail = mismatches.map((m) => `«${m.line}» (${m.sourceQuantity} ${m.unit})`).join(", ");
    const halted = await haltCandidate(
      candidate,
      `Mengde-kryssjekk: kilden oppgir ${detail}, men ingen ingrediens i utkastet har tilsvarende kanonisk mengde – mulig feiltolket tall (ADR 0101).`,
      stores,
    );
    return { candidate: halted, run: standardization.run, outcome: "halted" };
  }
  // Regnskap for kildelinjene (#609): kryssjekken over hopper over cups, oz og antall. Her skal hver
  // kildelinje som oppgir en mengde, uansett mål, gjenfinnes i en oppskriftslinje som har mengde.
  const accountingError = describeSourceLineAccounting(
    accountForSourceLines(extract.ingredientLines, ingredients),
  );
  if (accountingError !== null) {
    const halted = await haltCandidate(candidate, accountingError, stores);
    return { candidate: halted, run: standardization.run, outcome: "halted" };
  }
  const inventedError = describeInventedNumbers(standardization.data, ingredients, extract);
  if (inventedError !== null) {
    const halted = await haltCandidate(candidate, inventedError, stores);
    return { candidate: halted, run: standardization.run, outcome: "halted" };
  }
  // Koden legger til nedre verdi i et intervall, så leseren ser hele (#616), merker det kilden kaller
  // valgfritt (#769), og tar porsjoner og samlet
  // tid fra uthentingen, som er kontrollert mot kilden (#674, #689).
  const standardized = withSourceTotalTime(
    withServingsOrigin(
      {
        ...standardization.data,
        // Vurderingen av porsjonene følger oppskriften når kilden hentes på nytt (`withServingsOrigin`).
        ...(existing?.portions ? { portions: existing.portions } : {}),
        ingredients: withWeightsFromSourceRange(ingredients).map((line) =>
          withStatedEstimate(withSourceOptional(withSourceRange(line))),
        ),
      },
      extract,
    ),
    extract,
  );
  const adaptation = await stores.adaptations?.forSource(candidate.fingerprint);
  const basisProblems = adaptation ? await adaptationBasisProblems(adaptation, stores) : [];
  const adapted =
    basisProblems.length > 0
      ? { problems: basisProblems }
      : adaptation
        ? adaptRecipe(standardized, adaptation, {
            sourceTitle: candidate.sourceTitle ?? extract.title,
            sourceLines: extract.ingredientLines,
            isFinished: false,
          })
        : { recipe: standardized };
  if ("problems" in adapted) {
    const halted = await haltCandidate(
      candidate,
      `Tilpasningen kan ikke legges inn: ${adapted.problems.join(" ")}`,
      stores,
    );
    return { candidate: halted, run: standardization.run, outcome: "halted" };
  }
  let advanced = await advanceCandidate(
    candidate,
    "standardized",
    {
      provenanceRunIds: [...candidate.provenanceRunIds, standardization.run.id],
      recipeId: standardized.id,
    },
    stores,
  );
  // Parsing utføres av standardiseringsagenten (prompt v0.4.0) – ingen egen modellkjøring i v1.
  advanced = await advanceCandidate(advanced, "parsed", {}, stores);
  return {
    candidate: advanced,
    run: standardization.run,
    outcome: "advanced",
    data: validateOrThrow(Recipe, adapted.recipe, "Recipe"),
  };
}

/** Steg 7: semantisk dedup («samme rett?», lav terskel for forkastning). */
export async function runDedupStep(
  candidate: RecipeCandidate,
  artifacts: { extract: ExtractedRecipe; recipe: Recipe },
  client: ModelClient,
  stores: PipelineStores,
): Promise<StepResult<RecipeDedupDecision>> {
  const comparable = await stores.corpus.findComparableRecipes(
    normalizeTitleKey(artifacts.recipe.title),
    artifacts.extract.ingredientLines,
  );
  const dedup = await dedupRecipe(
    {
      candidateTitle: artifacts.recipe.title,
      candidateIngredientNames: artifacts.extract.ingredientLines,
      existing: comparable,
    },
    client,
  );
  if (!dedup.data) {
    const halted = await haltCandidate(
      candidate,
      dedup.run.errors.join("; ") || "Dedup-vurderingen validerte ikke.",
      stores,
    );
    return { candidate: halted, run: dedup.run, outcome: "halted" };
  }
  const withRun = parseCandidate({
    ...candidate,
    provenanceRunIds: [...candidate.provenanceRunIds, dedup.run.id],
  });
  if (dedup.data.decision === "duplicate" && candidate.sourceRefetchedAt !== undefined) {
    const halted = await haltCandidate(
      withRun,
      `Den nye kildeteksten gir samme rett som ${dedup.data.duplicateOfRecipeId ?? "en annen oppskrift"}: ${dedup.data.reasoning} ${KEEPS_CURRENT_VERSION}`,
      stores,
    );
    return { candidate: halted, run: dedup.run, outcome: "halted", data: dedup.data };
  }
  if (dedup.data.decision === "duplicate") {
    await stores.rejected.save(
      validateOrThrow(
        RejectedCandidate,
        {
          id: createIdOf(stores)(),
          candidateId: withRun.id,
          fingerprint: withRun.fingerprint,
          sourceUrl: withRun.sourceUrl,
          reason: "duplicate_semantic",
          duplicateOfRecipeId: dedup.data.duplicateOfRecipeId,
          notes: dedup.data.reasoning,
          rejectedAt: nowOf(stores)().toISOString(),
        },
        "RejectedCandidate",
      ),
    );
    return {
      candidate: await advanceCandidate(withRun, "rejected", {}, stores),
      run: dedup.run,
      outcome: "rejected",
      data: dedup.data,
    };
  }
  if (dedup.data.decision === "needs_review") {
    const halted = await haltCandidate(
      withRun,
      `Semantisk dedup er usikker: ${dedup.data.reasoning}`,
      stores,
    );
    return { candidate: halted, run: dedup.run, outcome: "halted", data: dedup.data };
  }
  return {
    candidate: await advanceCandidate(withRun, "deduped", {}, stores),
    run: dedup.run,
    outcome: "advanced",
    data: dedup.data,
  };
}

/**
 * Bygger kanoniseringsreferansene for en oppskrift: én per DISTINKT ingredientId, med kildens
 * ingredienslinjer som kontekst. Linjens egne `sourceLines` gjelder når oppskriften har dem, for
 * rekkefølgen kan være en annen enn i kilden (#1112). Eldre oppskrifter uten dem kobles på plassen når
 * antallet er det samme som i ekstraktet. Ellers refereres bare id-en.
 */
export function recipeCanonicalizationReferences(
  recipe: Pick<Recipe, "ingredients">,
  extract: Pick<ExtractedRecipe, "ingredientLines">,
): { recipeIngredientId: string; sourceLines: string[] }[] {
  const aligned =
    recipe.ingredients.length === extract.ingredientLines.length &&
    recipe.ingredients.every((line) => line.sourceLines === undefined);
  const byId = new Map<string, string[]>();
  recipe.ingredients.forEach((line, index) => {
    const sourceLines = byId.get(line.ingredientId) ?? [];
    const own =
      line.sourceLines ?? (aligned ? extract.ingredientLines.slice(index, index + 1) : []);
    sourceLines.push(...own.filter((sourceLine) => !sourceLines.includes(sourceLine)));
    byId.set(line.ingredientId, sourceLines);
  });
  return [...byId.entries()].map(([recipeIngredientId, sourceLines]) => ({
    recipeIngredientId,
    sourceLines,
  }));
}

/**
 * Lagrer et utkast til en ny ingrediens. Slugen avledes av id-en. Masse-faktatall (tetthet/standardvekt) belegges fra
 * start fra en godkjent kilde – Matvaretabellen primær, FAO fallback (ADR 0082/0083) – og settes bare ved et trygt
 * kildetreff. Resten fylles i agentkøen.
 */
export async function saveNewIngredient(
  {
    id,
    name,
    category,
    description,
  }: {
    id: string;
    name: string | undefined;
    category: Ingredient["category"] | undefined;
    description?: string;
  },
  stores: Pick<PipelineStores, "ingredients" | "massFacts">,
  timestamp: string,
): Promise<void> {
  const massFacts =
    name === undefined ? undefined : resolveIngredientMassFacts(id, name, timestamp);
  const { densityGramPerMl, gramPerPiece, gramPerPieceBySize, gramPerCountedUnit } =
    massFacts ?? {};
  const draft = validateOrThrow(
    Ingredient,
    {
      id,
      // Stor forbokstav på utkastnavn for konsistens med Matvaretabellen-importen (som er
      // kapitalisert). KI-steget leverer ofte små forbokstaver («bakepulver»); normaliseres her.
      canonicalName: name ? name.slice(0, 1).toUpperCase() + name.slice(1) : name,
      slug: id.replace(/^ing-/, ""),
      category,
      ...(description !== undefined ? { description } : {}),
      ...(densityGramPerMl !== undefined ? { densityGramPerMl } : {}),
      ...(gramPerPiece !== undefined ? { gramPerPiece } : {}),
      ...(gramPerPieceBySize !== undefined ? { gramPerPieceBySize } : {}),
      // Delenhets-standardvekter (ADR 0123) skal også reise med utkastet, ellers lagres bevis/
      // provenance for «1 fedd = 3 g» mens selve verdien droppes – og masse-/visningslaget finner
      // den ikke for pipeline-opprettede ingredienser (Codex P2).
      ...(gramPerCountedUnit !== undefined ? { gramPerCountedUnit } : {}),
      evidenceIds: [],
      status: "draft",
      isExampleData: false,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    "Ingredient",
  );
  await stores.ingredients.saveDraft(draft);
  // Persistér belegget (bevis + attributt-provenance) når storen finnes, slik at masse-faktatallene
  // er kildebelagte fra start (ellers er verdien satt, men uten lagret provenance).
  if (massFacts !== undefined && stores.massFacts !== undefined) {
    await stores.massFacts.saveDraft({
      evidence: massFacts.evidence,
      attributeProvenance: massFacts.attributeProvenance,
    });
  }
}

/**
 * Steg 8: kanonisering (ADR 0052/0056) – deduped → canonicalized. Én batch-modellkjøring per
 * oppskrift; deterministiske låser etterpå:
 *
 *   - DEKNING: nøyaktig én avgjørelse per distinkt ingredientId (ingen utelatt, ingen ekstra).
 *   - MÅL-LÅS: match_existing må peke på en id fra kandidatlisten (modell-oppfunnede id-er stoppes).
 *   - create_new: utkastet beholder oppskriftens id; slug avledes deterministisk av id-en.
 *   - needs_review-avgjørelser stopper kandidaten for manuell vurdering.
 *
 * Ved suksess skrives nye ingrediens-utkast via porten, og oppskriftens ingredientId-er pekes om
 * til de kanoniske id-ene (revalidert mot Recipe-skjemaet).
 */
export async function runCanonicalizeStep(
  candidate: RecipeCandidate,
  artifacts: { extract: ExtractedRecipe; recipe: Recipe },
  client: ModelClient,
  stores: PipelineStores,
): Promise<
  StepResult<{
    recipe: Recipe;
    result: RecipeCanonicalizationResult;
    lineMatches: CanonicalizationLineMatch[];
  }>
> {
  const references = recipeCanonicalizationReferences(artifacts.recipe, artifacts.extract);
  const candidates = await stores.ingredients.listCanonical();
  const canonicalization = await canonicalizeRecipeIngredients({ references, candidates }, client);
  if (!canonicalization.data) {
    const halted = await haltCandidate(
      candidate,
      canonicalization.run.errors.join("; ") || "Kanoniseringen validerte ikke.",
      stores,
    );
    return { candidate: halted, run: canonicalization.run, outcome: "halted" };
  }
  const decisions = canonicalization.data.decisions;
  // Ingrediensene en gjennomgått tilpasning har valgt, er avgjort, uansett hva modellen svarer.
  const settledIds = new Set(
    artifacts.recipe.ingredients.flatMap(({ ingredientId, confirmedIngredientId }) =>
      confirmedIngredientId === ingredientId ? [ingredientId] : [],
    ),
  );

  // Deterministiske låser. Alle brudd samles før vi stopper, så feilmeldingen er komplett.
  const referenceIds = new Set(references.map((reference) => reference.recipeIngredientId));
  const decidedIds = new Set(decisions.map((decision) => decision.recipeIngredientId));
  const candidateIds = new Set(candidates.map((entry) => entry.id));
  const violations: string[] = [];
  for (const id of referenceIds) {
    if (!decidedIds.has(id)) violations.push(`Mangler avgjørelse for ${id}.`);
  }
  for (const id of decidedIds) {
    if (!referenceIds.has(id)) violations.push(`Avgjørelse for ukjent referanse ${id}.`);
  }
  for (const decision of decisions) {
    if (
      decision.decision === "match_existing" &&
      decision.canonicalIngredientId !== undefined &&
      !candidateIds.has(decision.canonicalIngredientId)
    ) {
      violations.push(
        `match_existing for ${decision.recipeIngredientId} peker på ukjent kandidat ${decision.canonicalIngredientId}.`,
      );
    }
    if (decision.decision === "create_new") {
      const slug = decision.recipeIngredientId.replace(/^ing-/, "");
      if (!Slug.safeParse(slug).success) {
        violations.push(
          `create_new for ${decision.recipeIngredientId}: kan ikke avlede gyldig slug («${slug}»).`,
        );
      }
    }
  }
  if (violations.length > 0) {
    const halted = await haltCandidate(
      candidate,
      `Kanonisering avvist av deterministiske låser: ${violations.join(" ")}`,
      stores,
    );
    return { candidate: halted, run: canonicalization.run, outcome: "halted" };
  }

  // needs_review stopper kandidaten for manuell vurdering (ingen delvis fremdrift).
  const needsReview = decisions.filter(
    ({ decision, recipeIngredientId }) =>
      decision === "needs_review" && !settledIds.has(recipeIngredientId),
  );
  if (needsReview.length > 0) {
    const summary = needsReview
      .map((decision) => `${decision.recipeIngredientId} (${decision.mergeReason})`)
      .join("; ");
    const halted = await haltCandidate(
      candidate,
      `Kanonisering krever manuell vurdering: ${summary}`,
      stores,
    );
    return {
      candidate: halted,
      run: canonicalization.run,
      outcome: "halted",
      data: { recipe: artifacts.recipe, result: canonicalization.data, lineMatches: [] },
    };
  }

  // Bygg og lagre create_new-utkast (validert), og pek oppskriftens linjer om til kanoniske id-er.
  const timestamp = nowOf(stores)().toISOString();
  const idMapping = new Map<string, string>();
  for (const decision of decisions) {
    const { recipeIngredientId, proposedNameNb } = decision;
    if (settledIds.has(recipeIngredientId)) continue;
    if (decision.decision === "match_existing" && decision.canonicalIngredientId !== undefined) {
      idMapping.set(recipeIngredientId, decision.canonicalIngredientId);
      continue;
    }
    await saveNewIngredient(
      {
        id: recipeIngredientId,
        name: proposedNameNb,
        category: decision.categories[0],
        // Forbehold fra kanoniseringen skal REISE MED utkastet (Codex-review, PR #149): senere
        // steg (fagagenter, skeptiker, publiseringsgate) og mennesker skal se dem uten å måtte
        // grave i runs-/svar-artefaktene.
        ...(decision.reviewFlags.length > 0
          ? { description: `Kanoniseringsforbehold: ${decision.reviewFlags.join("; ")}.` }
          : {}),
      },
      stores,
      timestamp,
    );
  }
  // Avgjørelsen gjelder navnet, ikke linjen: «basilikum» er samme urt i en tørket og en fersk linje, men
  // to ingredienser når begge finnes (#887). Det samme gjelder fersk og hermetisk mais (#913). Tilstanden på
  // linjen avgjør derfor hvilken av dem den får.
  const updatedRecipe = validateOrThrow(
    Recipe,
    {
      ...artifacts.recipe,
      ingredients: artifacts.recipe.ingredients.map((line) => ({
        ...line,
        ingredientId:
          line.confirmedIngredientId ??
          ingredientIdForCondition(
            {
              condition: line.condition,
              ingredientId: idMapping.get(line.ingredientId) ?? line.ingredientId,
            },
            candidates,
          ),
      })),
      updatedAt: timestamp,
    },
    "Recipe",
  );

  // PER-LINJE match-resultat (ADR 0118), nøklet på POSISJON (ikke kanonisk id) – to kildeingredienser
  // kan matche samme kanoniske ingrediens med ulik confidence, så en id-nøkkel ville skjult den ene
  // (Codex P1). Bygges fra ORIGINALlinjene (før re-nøkling) joinet mot avgjørelsene per kilde-id, i
  // oppskriftens rekkefølge (re-nøklingen bevarer rekkefølgen, så posisjonen er den samme). Persisteres av CLI-et for review-steget.
  const decisionByOriginalId = new Map(
    decisions.map((decision) => [decision.recipeIngredientId, decision]),
  );
  const lineMatches: CanonicalizationLineMatch[] = artifacts.recipe.ingredients.map(
    (line, linePosition) => {
      const decision = decisionByOriginalId.get(line.ingredientId);
      return {
        linePosition,
        ingredientId: updatedRecipe.ingredients[linePosition]!.ingredientId,
        decision: decision?.decision === "match_existing" ? "match_existing" : "create_new",
        mergeConfidence: decision?.mergeConfidence ?? 1,
        mergeReason: decision?.mergeReason ?? "Ingen begrunnelse registrert.",
        reviewFlags: decision?.reviewFlags ?? [],
      };
    },
  );

  const advanced = await advanceCandidate(
    candidate,
    "canonicalized",
    { provenanceRunIds: [...candidate.provenanceRunIds, canonicalization.run.id] },
    stores,
  );
  return {
    candidate: advanced,
    run: canonicalization.run,
    outcome: "advanced",
    data: { recipe: updatedRecipe, result: canonicalization.data, lineMatches },
  };
}

/** Distinkte ingrediens-id-er i en oppskrift, i første-forekomst-rekkefølge (navn fra første treff). */
function distinctRecipeIngredients(
  recipe: Pick<Recipe, "ingredients">,
): { ingredientId: string }[] {
  const seen = new Set<string>();
  const result: { ingredientId: string }[] = [];
  for (const line of recipe.ingredients) {
    if (seen.has(line.ingredientId)) continue;
    seen.add(line.ingredientId);
    result.push({ ingredientId: line.ingredientId });
  }
  return result;
}

/** Låntaker-ingrediens som får dekket næringen sin via et datalån, med utlånerens næringsbevis. */
interface BorrowedNutrition {
  /** Utlåner-ingrediensens id (den som HAR næringsdataene). */
  lenderId: string;
  /** Utlånerens næringsbevis (ekte, persisterte `EvidenceItem` med kilde) – brukes til dekningsrapport. */
  lenderEvidence: EvidenceItem[];
}

/**
 * Datalånene som gjelder: de redigerbare fra databasen foran kode-seedet, uten lån fra slettede
 * ingredienser (ADR 0174), som på nettsiden. En forbigående DB-feil stopper ikke kjøringen; da gjelder
 * kode-seedet alene.
 */
async function activeDataBorrows(
  stores: Pick<PipelineStores, "dataBorrows">,
): Promise<IngredientDataBorrow[]> {
  const fromDb = (await stores.dataBorrows?.list().catch(() => [])) ?? [];
  return dropBorrowsFromDeletedLenders(
    unionIngredientDataBorrows(INGREDIENT_DATA_BORROWS, fromDb),
    stores.dataBorrows?.deletedLenderIds ?? new Set(),
  );
}

/**
 * Oppskriftens låntaker-ingredienser som får NÆRING via et aktivt datalån (ADR 0130/0131), nøklet på
 * låntakerens id, med utlånerens faktiske næringsbevis. Dette er de SAMME lånene skåringen union-er inn
 * (`runScoreStep`). Brukes konsistent av levedyktighets-/tom-side-gaten (`assessIngredientReadiness`),
 * dekningsrapporten (`runGatherEvidenceStep`) OG `missing_nutrition`-detektoren (`runReviewStep`), så en
 * låntaker (f.eks. kajennepepper ← chilipulver) verken holder retten tilbake, rapporteres som udekket,
 * eller gir en falsk «mangler næring»-review – når skåringen straks fyller hullet. DB-lån (hvis en
 * `dataBorrows`-store er injisert) union-es over kode-seedet (DB vinner); en forbigående DB-feil faller
 * trygt tilbake til kun seedet. Tar bare med låntakere der utlåneren faktisk HAR næringsdata.
 */
export async function recipeBorrowedNutrition(
  recipe: Pick<Recipe, "ingredients">,
  stores: Pick<PipelineStores, "evidence" | "dataBorrows">,
): Promise<Map<string, BorrowedNutrition>> {
  const byBorrower = new Map<string, BorrowedNutrition>();
  const active = await activeDataBorrows(stores);
  const recipeIngredientIds = new Set(recipe.ingredients.map((line) => line.ingredientId));
  for (const borrow of active) {
    if (!recipeIngredientIds.has(borrow.ingredientId)) continue;
    if (borrow.nutritionFromId === undefined) continue;
    const lenderEvidence = await stores.evidence.nutritionFor(borrow.nutritionFromId);
    if (lenderEvidence.length > 0) {
      byBorrower.set(borrow.ingredientId, { lenderId: borrow.nutritionFromId, lenderEvidence });
    }
  }
  return byBorrower;
}

/**
 * Steg 9: fagagent-/bevisinnsamling (ADR 0052 steg 9 / ADR 0057) – canonicalized →
 * evidence_gathered. For ernæring (health) er kilden Matvaretabellen, som er STRUKTURERT, så
 * beleggingen er DETERMINISTISK (ingen modellkjøring): hver ingrediens slås opp mot godkjent
 * ernæringsbevis, og resultatet er en dekningsrapport som gjør hullene eksplisitte. Ingen
 * påstand uten kilde – udekkede ingredienser får tom evidens og rapporteres som hull.
 *
 * (Den KI-baserte fagagenten `gatherEvidence` er reservert USTRUKTURERTE kilder – f.eks. en
 * miljø-/velferdsrapport som må leses – og aktiveres når slike kildeutdrag finnes. I dag har vi
 * kun den strukturerte Matvaretabellen-kilden, så steget er rent deterministisk.)
 */
export async function runGatherEvidenceStep(
  candidate: RecipeCandidate,
  recipe: Recipe,
  stores: PipelineStores,
): Promise<StepResult<RecipeEvidenceGatheringResult>> {
  const startedAt = nowOf(stores)().toISOString();

  // Er varene å få? Sjekkes før noe annet, så det ikke hentes data til en rett som må tilpasses eller forkastes.
  const unavailable = await unavailableIngredients(candidate, recipe, stores);
  if (unavailable.length > 0) {
    const parked = await advanceCandidate(
      candidate,
      "blocked_on_ingredients",
      {
        lastError: `HOLDT TILBAKE. ${AVAILABILITY_STOP} ${unavailable.join(" ")}`,
        provenanceRunIds: [...candidate.provenanceRunIds],
      },
      stores,
    );
    return { candidate: parked, outcome: "advanced" };
  }

  // LEVEDYKTIGHETS-GATEN (ADR 0093, reviderer ADR 0089) kjøres FØRST: bare «de aller tynneste»
  // holdes tilbake. Kan retten ikke gi NOEN delskår (ingen substansiell linje har både løst masse og
  // et dimensjonsbevis), holdes den tilbake (canonicalized → blocked_on_ingredients) med en presis
  // arbeidsliste – en re-inntakbar admin-kø for datautfylling, ikke innholds-review. Ellers
  // fortsetter retten til skåring; manglende dimensjoner vises senere som «Ikke vurdert».
  const borrowedNutrition = await recipeBorrowedNutrition(recipe, stores);
  const nutritionFromBorrow = new Set(borrowedNutrition.keys());
  const closedGaps = await closedGapsInRecipe(recipe, stores);
  const readiness = await assessIngredientReadiness(recipe, stores, { nutritionFromBorrow });

  // MAL-UTEN-MENGDER-RUTEN (ADR 0163/0164, Fase A-funn #3): en rendyrket «komponer selv»-/teknikk-mal
  // har NULL substansielle linjer og minst én uspesifisert – ALLE linjer er «etter smak»/garnityr. Det
  // er et INNHOLDS-problem (mengdene finnes ikke i kilden), ikke et datautfyllings-problem:
  // datautfyllings-køen (blocked_on_ingredients) kan aldri tømme den – fill-in har ingenting å fylle, og
  // `--apply` rører uansett aldri uspesifiserte linjer. Rut den derfor DIREKTE til innholds-review
  // (canonicalized → needs_review) med de deterministiske ill_defined_quantity-blockerne
  // (`detectRecipeShapeReviewIssues` flagger hver uspesifiserte linje), så admin setter mengder
  // (set_quantity ⇒ requeue ⇒ bevis/skåring for første gang) eller forkaster i vurderingsflaten (ADR
  // 0160). Kandidaten har med vilje INGEN skårer her (bevis/skåring er aldri kjørt); vurderingssiden
  // re-beregner deterministisk fra fil + resolusjoner og tåler manglende skår. Ruten krever at
  // issue-artefaktet KAN persisteres – uten en `reviewIssues`-store ville needs_review-kandidaten stått
  // uten noe å løse, så da faller vi trygt tilbake til den ærlige hold-tilbake-køen under.
  const isUnspecifiedTemplate =
    !readiness.viable && readiness.substantialLines === 0 && readiness.unspecifiedLines > 0;
  if (isUnspecifiedTemplate && stores.reviewIssues) {
    const detectedAt = nowOf(stores)().toISOString();
    const shapeIssues = openedAfterRefetch(candidate, [
      ...detectMissingServingsReviewIssues(candidate.id, recipe, detectedAt),
      ...detectRecipeShapeReviewIssues(candidate.id, recipe.ingredients, detectedAt),
    ]);
    await stores.reviewIssues.save(
      candidate.id,
      await withRegisteredIssues(candidate, recipe, shapeIssues, stores.reviewIssues),
    );
    // Ingen `lastError`: dette er en normal ruting til vurdering, ikke et stoppet forsøk – forklaringen
    // ligger i review-issuene admin faktisk løser, ikke i en feiltekst.
    const routed = await advanceCandidate(
      candidate,
      "needs_review",
      { provenanceRunIds: [...candidate.provenanceRunIds] },
      stores,
    );
    return { candidate: routed, outcome: "advanced" };
  }

  // HOLD TILBAKE når retten enten er for tynn til en skår (ADR 0093) ELLER har en ingrediens med tom
  // side – mangler all næringsdata (ADR 0098 / tilbakemelding #2b) – sistnevnte selv om retten ellers
  // er levedyktig. Begge går til den re-inntakbare admin-køen (blocked_on_ingredients).
  if (readiness.heldBack) {
    const report = describeHeldBack(readiness);
    const parked = await advanceCandidate(
      candidate,
      "blocked_on_ingredients",
      { lastError: report, provenanceRunIds: [...candidate.provenanceRunIds] },
      stores,
    );
    return { candidate: parked, outcome: "advanced" };
  }

  const ingredients = distinctRecipeIngredients(recipe);
  // Lesbare navn fra korpuset (Matvaretabellen + pipeline-utkast) – faller tilbake på id-en.
  const nameById = new Map(
    (await stores.ingredients.listCanonical()).map((entry) => [entry.id, entry.canonicalName]),
  );

  const coverage: RecipeEvidenceGatheringResult["coverage"] = [];
  const gatheredEvidenceIds: string[] = [];
  const sourceRecordIds = new Set<string>();
  for (const { ingredientId } of ingredients) {
    const ingredientName = nameById.get(ingredientId) ?? ingredientId;
    const evidence = await stores.evidence.nutritionFor(ingredientId);
    if (evidence.length > 0) {
      const evidenceIds = evidence.map((item) => item.id);
      gatheredEvidenceIds.push(...evidenceIds);
      // Registrer ALLE kilder bak beviset (ikke bare den første), så run-/rapport-provenance er
      // komplett ved blandede kilder (Codex-review, PR #151).
      const ingredientSourceIds = [
        ...new Set(
          evidence
            .map((item) => item.source.sourceRecordId)
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      for (const id of ingredientSourceIds) sourceRecordIds.add(id);
      coverage.push({
        ingredientId,
        ingredientName,
        dimension: "health",
        covered: true,
        evidenceIds,
        ...(ingredientSourceIds[0] ? { sourceRecordId: ingredientSourceIds[0] } : {}),
      });
    } else if (borrowedNutrition.has(ingredientId)) {
      // Låntaker uten egen næring, men dekket via datalån (ADR 0130/0131) – samme lån skåringen bruker.
      // Rapportér som DEKKET via utlånerens (ekte, kildebelagte) næringsbevis, ikke som et hull.
      const borrowed = borrowedNutrition.get(ingredientId)!;
      const evidenceIds = borrowed.lenderEvidence.map((item) => item.id);
      const ingredientSourceIds = [
        ...new Set(
          borrowed.lenderEvidence
            .map((item) => item.source.sourceRecordId)
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      for (const id of ingredientSourceIds) sourceRecordIds.add(id);
      coverage.push({
        ingredientId,
        ingredientName,
        dimension: "health",
        covered: true,
        evidenceIds,
        ...(ingredientSourceIds[0] ? { sourceRecordId: ingredientSourceIds[0] } : {}),
        note: `Dekket via datalån (næring lånt fra ${borrowed.lenderId}).`,
      });
    } else {
      coverage.push({
        ingredientId,
        ingredientName,
        dimension: "health",
        covered: false,
        evidenceIds: [],
        note: closedGaps.has(gapDimensionKey(ingredientId, "nutrition"))
          ? "Næring er avklart som ikke aktuelt for ingrediensen (ADR 0178)."
          : "Ingen godkjent ernæringskilde dekker ingrediensen ennå.",
      });
    }
  }

  const coveredCount = coverage.filter((entry) => entry.covered).length;
  const result = validateOrThrow(
    RecipeEvidenceGatheringResult,
    {
      recipeId: recipe.id,
      dimension: "health",
      coverage,
      coveredCount,
      gapCount: coverage.length - coveredCount,
    },
    "RecipeEvidenceGatheringResult",
  );

  // Deterministisk ProvenanceRun (ingen modell): inn-/ut-hash gjør kjøringen reproduserbar.
  const completedAt = nowOf(stores)().toISOString();
  const outputHash = contentHash(JSON.stringify(result));
  const run = validateOrThrow(
    ProvenanceRun,
    {
      id: createIdOf(stores)(),
      runType: "source_import",
      status: "succeeded",
      createdBy: "system",
      startedAt,
      completedAt,
      inputHash: contentHash(JSON.stringify(ingredients)),
      outputHash,
      sourceIds: [...sourceRecordIds],
      evidenceIds: gatheredEvidenceIds,
      steps: [
        {
          id: createIdOf(stores)(),
          stepType: "validation",
          status: "succeeded",
          startedAt,
          completedAt,
          errors: [],
        },
      ],
      notes: `Deterministisk ernæringsbevis (health): ${coveredCount}/${coverage.length} ingredienser dekket.`,
    },
    "ProvenanceRun",
  );

  const advanced = await advanceCandidate(
    candidate,
    "evidence_gathered",
    { provenanceRunIds: [...candidate.provenanceRunIds, run.id] },
    stores,
  );
  return { candidate: advanced, run, outcome: "advanced", data: result };
}

export interface ScoreStepData {
  /** Ikke-null skårer (health/environment/welfare/ethics) for retten. */
  scores: Score[];
  result: RecipeScoresV2Result;
}

/**
 * Steg 10 (+11): skåring (ADR 0052 / ADR 0061) – evidence_gathered → scored, eller → rejected via
 * etikk-forkastningsgaten. DETERMINISTISK kode (ingen KI; sterkere garanti, ADR 0052 steg 10):
 * kjører de ratifiserte oppskrifts-formlene (`recipeScoresV2`, ADR 0175) over rettens masse-løste,
 * kildebelagte ingredienser. Manglende data holder aldri retten tilbake – skår/confidence reflekterer dekningen
 * (lav confidence + caveats), og uspesifiserte/uløste mengder gir «grovt estimert».
 */
/**
 * Bytter ut kode-seedets velferdsrubrikk med rubrikken for det AKTIVE kildedyret (ADR 0131-speil).
 * Når en `welfareSources`-store er injisert, union-es DB-klassifiseringene over seedet (DB vinner per
 * ingrediens). For ingredienser der DB endrer kildedyret (eller klassifiserer et som seedet ikke dekker,
 * f.eks. en utkast-ingrediens), fjernes nøyaktig seed-rubrikkens bevis (matchet på deres deterministiske
 * id-er fra `welfareEvidenceForSource`) og rubrikken for det aktive kildedyret legges til. Admin-
 * innlagte velferdsbevis og øvrige dimensjoner er urørt. Utelatt store, tom liste eller lesefeil ⇒
 * uendret (kun seed). Brukes av BÅDE skåringen og vurderingen, så de ikke kan skille lag.
 * Velferdstallene er fortsatt deterministiske (prinsipp 9); kildedyret velger kun rubrikk.
 */
export async function activeWelfareResolver(
  stores: Pick<PipelineStores, "welfareSources">,
): Promise<(ingredientId: string, evidence: EvidenceItem[]) => EvidenceItem[]> {
  const unchanged = (_id: string, evidence: EvidenceItem[]) => evidence;
  if (!stores.welfareSources) return unchanged;
  let dbWelfare: IngredientWelfareSource[] = [];
  try {
    dbWelfare = await stores.welfareSources.list();
  } catch {
    // Forbigående DB-/RLS-/tabellfeil skal ikke stoppe kjøringen – fall tilbake til seedet (som web).
    return unchanged;
  }
  if (dbWelfare.length === 0) return unchanged;
  const seedAnimalById = new Map<string, WelfareSourceAnimal>(
    INGREDIENT_WELFARE_SOURCES.map((source) => [source.ingredientId, source.sourceAnimal]),
  );
  const activeAnimalById = new Map<string, WelfareSourceAnimal>(
    unionIngredientWelfareSources(INGREDIENT_WELFARE_SOURCES, dbWelfare).map((source) => [
      source.ingredientId,
      source.sourceAnimal,
    ]),
  );
  return (ingredientId, evidence) => {
    const activeAnimal = activeAnimalById.get(ingredientId);
    const seedAnimal = seedAnimalById.get(ingredientId);
    if (activeAnimal === seedAnimal) return evidence; // DB endret ikke kildedyret.
    const seedRubricIds = new Set(
      (seedAnimal ? welfareEvidenceForSource(ingredientId, seedAnimal) : []).map((e) => e.id),
    );
    const kept = evidence.filter((item) => !seedRubricIds.has(item.id));
    const activeRubric = activeAnimal ? welfareEvidenceForSource(ingredientId, activeAnimal) : [];
    return [...kept, ...activeRubric];
  };
}

/**
 * Løser underoppskriftene en oppskrift (transitivt) refererer via `subRecipeId` (ADR 0120), til et
 * `recipesById`-oppslag for skåringens utflating. Bruker `corpus.getRecipeById` når den finnes; uten den
 * (smale tester) returneres et tomt oppslag (ingen utflating). Sykkel-/dybde-vakt: en allerede besøkt id
 * hoppes over, og dybden begrenses (samme backstop-ånd som selve utflatingen).
 */
async function resolveSubRecipes(
  recipe: Recipe,
  stores: PipelineStores,
): Promise<Map<string, Recipe>> {
  const recipesById = new Map<string, Recipe>();
  const getRecipeById = stores.corpus.getRecipeById?.bind(stores.corpus);
  if (!getRecipeById) return recipesById;
  const MAX_DEPTH = 5;
  const seen = new Set<string>([recipe.id]);
  let frontier = recipe.ingredients
    .map((line) => line.subRecipeId)
    .filter((id): id is string => id !== undefined && !seen.has(id));
  for (let depth = 0; depth < MAX_DEPTH && frontier.length > 0; depth++) {
    const next: string[] = [];
    for (const id of frontier) {
      if (seen.has(id)) continue;
      seen.add(id);
      const sub = await getRecipeById(id);
      if (!sub) continue;
      recipesById.set(id, sub);
      for (const line of sub.ingredients) {
        if (line.subRecipeId !== undefined && !seen.has(line.subRecipeId))
          next.push(line.subRecipeId);
      }
    }
    frontier = next;
  }
  return recipesById;
}

/** Dataene en oppskrift skåres med, slik de er etter datalån og kildedyr. */
interface ScoringBasis {
  /** Underoppskriftene oppskriften viser til (ADR 0120). */
  recipesById: Map<string, Recipe>;
  ingredientsById: Map<string, Ingredient>;
  evidenceByIngredientId: Map<string, EvidenceItem[]>;
  /** Ingrediensene i oppskriften og underoppskriftene, uten duplikater. */
  distinctIds: string[];
}

/**
 * Henter skåringsgrunnlaget. Brukes av skåringen (`runScoreStep`) og av vurderingen (`runReviewStep`),
 * som må kjenne de samme tetthetene for å se hvilke linjer skåringen ikke får med (#582).
 */
async function loadScoringBasis(
  recipe: Recipe,
  stores: PipelineStores,
  computedAt: string,
): Promise<ScoringBasis> {
  // Underoppskrift-utflating (ADR 0120): løs refererte underoppskrifter og ta med ingrediensene deres i
  // oppslagene, så foreldrerettens skår bygger på de faktiske råvarene (prinsipp 8), ikke en plassholder.
  const recipesById = await resolveSubRecipes(recipe, stores);
  const distinctIds = [
    ...new Set([
      ...recipe.ingredients.map((line) => line.ingredientId),
      ...[...recipesById.values()].flatMap((sub) =>
        sub.ingredients.map((line) => line.ingredientId),
      ),
    ]),
  ];
  const ingredientsById = new Map<string, Ingredient>();
  const evidenceByIngredientId = new Map<string, EvidenceItem[]>();
  for (const id of distinctIds) {
    const ingredient = await stores.ingredients.getById(id);
    if (ingredient) ingredientsById.set(id, ingredient);
    // Slå sammen ernærings- (health), miljø- (environment) og dyrevelferdsbevis (welfare) –
    // recipeScoresV2 plukker hver dimensjon fra samme bevis-liste, så miljø-/velferds-/etikkskår
    // beregnes når bevis finnes (ADR 0069 miljø, ADR 0075 velferd).
    evidenceByIngredientId.set(id, [
      ...(await stores.evidence.nutritionFor(id)),
      ...(await stores.evidence.environmentFor(id)),
      ...(await stores.evidence.welfareFor(id)),
    ]);
  }

  // Datalån (ADR 0130/0131): låntakere uten egen næring/tetthet (limesaft, kajennepepper …) låner fra
  // en lignende korpus-ingrediens – samme rene kjerne (`expandIngredientDataBorrows`) som web-laget, så
  // skåringen er konsistent også utenfor web-bundlet. De redigerbare DB-lånene (hvis en `dataBorrows`-
  // store er injisert) union-es over kode-seedet, DB vinner per låntaker; ellers brukes kun seedet.
  // Utlånerens data hentes via de samme storene (korpuset). Lånt tetthet settes på låntakeren (kun når
  // den selv mangler den), lånte næringsbevis union-es inn. Kun næring/tetthet – IKKE miljø/velferd.
  const activeBorrows = await activeDataBorrows(stores);
  const borrowsInRecipe = activeBorrows.filter((b) => ingredientsById.has(b.ingredientId));
  if (borrowsInRecipe.length > 0) {
    const lenderIds = new Set(
      borrowsInRecipe
        .flatMap((b) => [b.nutritionFromId, b.densityFromId])
        .filter((id): id is string => id !== undefined),
    );
    const lenderEvidenceById = new Map<string, EvidenceItem[]>();
    const lenderDensityById = new Map<string, number | undefined>();
    for (const lenderId of lenderIds) {
      lenderEvidenceById.set(lenderId, await stores.evidence.nutritionFor(lenderId));
      lenderDensityById.set(
        lenderId,
        (await stores.ingredients.getById(lenderId))?.densityGramPerMl,
      );
    }
    const { borrowedEvidenceByIngredientId, borrowedDensityByIngredientId } =
      expandIngredientDataBorrows(borrowsInRecipe, {
        lenderEvidenceById,
        lenderDensityById,
        now: computedAt,
      });
    for (const [id, borrowed] of borrowedDensityByIngredientId) {
      const current = ingredientsById.get(id);
      if (current && current.densityGramPerMl === undefined) {
        ingredientsById.set(id, { ...current, densityGramPerMl: borrowed.value });
      }
    }
    for (const [id, borrowed] of borrowedEvidenceByIngredientId) {
      evidenceByIngredientId.set(id, [...(evidenceByIngredientId.get(id) ?? []), ...borrowed]);
    }
  }

  // Redigerbare kildedyr (ADR 0131-speil): samme utvidelse som vurderingen (`runReviewStep`) bruker,
  // så skår og vurdering aldri er uenige om en ingrediens har velferdsdata.
  const resolveWelfare = await activeWelfareResolver(stores);
  for (const id of distinctIds) {
    evidenceByIngredientId.set(id, resolveWelfare(id, evidenceByIngredientId.get(id) ?? []));
  }

  return { recipesById, ingredientsById, evidenceByIngredientId, distinctIds };
}

/** Skårene slik skåringssteget regner dem, uten å lagre noe. */
export async function computeRecipeScores(
  recipe: Recipe,
  stores: PipelineStores,
  computedAt: string,
) {
  const { distinctIds, ...basis } = await loadScoringBasis(recipe, stores, computedAt);
  return { distinctIds, result: recipeScoresV2({ recipe, ...basis }, { computedAt }) };
}

export async function runScoreStep(
  candidate: RecipeCandidate,
  recipe: Recipe,
  stores: PipelineStores,
): Promise<StepResult<ScoreStepData>> {
  const startedAt = nowOf(stores)().toISOString();
  const computedAt = startedAt;

  const { result, distinctIds } = await computeRecipeScores(recipe, stores, computedAt);
  const scores: Score[] = [
    result.health,
    result.environment,
    result.welfare.assessed ? result.welfare.score : null,
    result.ethics,
  ].filter((s): s is Score => s !== null);

  const completedAt = nowOf(stores)().toISOString();
  const run = validateOrThrow(
    ProvenanceRun,
    {
      id: createIdOf(stores)(),
      runType: "scoring",
      status: "succeeded",
      createdBy: "system",
      startedAt,
      completedAt,
      inputHash: contentHash(JSON.stringify({ recipeId: recipe.id, distinctIds })),
      outputHash: contentHash(JSON.stringify(scores)),
      sourceIds: [],
      steps: [
        {
          id: createIdOf(stores)(),
          stepType: "scoring",
          status: "succeeded",
          startedAt,
          completedAt,
          errors: [],
        },
      ],
      notes:
        `Skåring (recipeScoresV2): ${scores.map((s) => `${s.dimension}=${s.value.toFixed(0)}`).join(", ") || "ingen skår (manglende data)"}; ` +
        `massedekning ${(result.massCoverage * 100).toFixed(0)} %.`,
    },
    "ProvenanceRun",
  );

  // Statusmaskinen tillater bare evidence_gathered → scored (og scored → rejected). Avanser derfor
  // ALLTID til `scored` først; etikk-forkastningsgaten (steg 11) tar deretter scored → rejected.
  const scored = await advanceCandidate(
    candidate,
    "scored",
    { provenanceRunIds: [...candidate.provenanceRunIds, run.id] },
    stores,
  );

  // Etikk-forkastningsgaten: KUN når etikk faktisk kunne beregnes og er under terskelen.
  if (result.ethics && shouldRejectForEthics(result.ethics.value)) {
    await stores.rejected.save(
      validateOrThrow(
        RejectedCandidate,
        {
          id: createIdOf(stores)(),
          candidateId: candidate.id,
          fingerprint: candidate.fingerprint,
          sourceUrl: candidate.sourceUrl,
          reason: "ethics_below_threshold",
          ethicsScore: result.ethics.value,
          formulaVersion: result.ethics.formulaVersion,
          rejectedAt: completedAt,
        },
        "RejectedCandidate",
      ),
    );
    const rejected = await advanceCandidate(scored, "rejected", {}, stores);
    return { candidate: rejected, run, outcome: "rejected", data: { scores, result } };
  }

  return { candidate: scored, run, outcome: "advanced", data: { scores, result } };
}

/** Kort, lesbar subjektbeskrivelse av oppskriften (tittel + porsjoner) til forklarings-prompten. */
export function recipeSubjectDescription(
  recipe: Pick<Recipe, "title" | "servings" | "ingredients">,
): string {
  const distinct = new Set(recipe.ingredients.map((line) => line.ingredientId)).size;
  return `${recipe.title} (${recipe.servings} porsjoner, ${distinct} ulike ingredienser).`;
}

/**
 * Deterministisk vurderingsgrunnlag (ADR 0063) til forklarings-prompten: rettens skårer med verdi,
 * confidence, delskår-faktorer og forbehold. Agenten skal KUN formidle dette – ikke vurdere på nytt.
 */
export function recipeAssessmentSummary(scores: readonly Score[]): string {
  if (scores.length === 0) {
    return "Ingen skårer kunne beregnes (for lite kildebelagt data). Forklar at vurderingen mangler grunnlag.";
  }
  return scores
    .map((score) => {
      const factors = score.explanation.factors
        .map(
          (f) =>
            `${f.label} (bidrag ${(f.contribution ?? 0).toFixed(1)}, vekt ${((f.weight ?? 0) * 100).toFixed(0)} %)`,
        )
        .join("; ");
      const caveats = score.explanation.caveats.length
        ? `\n  Forbehold: ${score.explanation.caveats.join(" | ")}`
        : "";
      return (
        `### ${score.dimension} = ${score.value.toFixed(1)}/100 (confidence ${(score.confidence * 100).toFixed(0)} %, ${score.formulaVersion})\n` +
        `  ${score.explanation.summary}\n  Delskårer: ${factors || "ingen"}${caveats}`
      );
    })
    .join("\n\n");
}

/**
 * Steg 12: forklaring (ADR 0052 / ADR 0063) – scored → explained. KI-steg: forklarings-agenten
 * skriver kort (klart språk) + teknisk forklaring av det FORELIGGENDE skåringsgrunnlaget (ingen nye
 * vurderinger). Grunnlaget bygges deterministisk fra rettens skårer; agenten formidler det ærlig,
 * inkludert usikkerhet. Validert mot Explanation før kandidaten avanseres.
 */
export async function runExplainStep(
  candidate: RecipeCandidate,
  recipe: Recipe,
  scores: readonly Score[],
  client: ModelClient,
  stores: PipelineStores,
): Promise<StepResult<Explanation>> {
  const explanation = await generateExplanation(
    {
      subjectType: "recipe",
      subjectDescription: recipeSubjectDescription(recipe),
      assessmentSummary: recipeAssessmentSummary(scores),
    },
    client,
  );
  if (!explanation.data) {
    const halted = await haltCandidate(
      candidate,
      explanation.run.errors.join("; ") || "Forklaringen validerte ikke.",
      stores,
    );
    return { candidate: halted, run: explanation.run, outcome: "halted" };
  }
  const advanced = await advanceCandidate(
    candidate,
    "explained",
    { provenanceRunIds: [...candidate.provenanceRunIds, explanation.run.id] },
    stores,
  );
  return { candidate: advanced, run: explanation.run, outcome: "advanced", data: explanation.data };
}

/**
 * Bygger konteksten utstyrssteget (guided-step-generation, ADR 0064) gir agenten: rettens tittel,
 * ingredienslinjene slik leseren ser dem (`presentIngredientLine`) og fritekst-fremgangsmåten. En mengde
 * som bare er et beregningsanslag, er ikke med, så agenten aldri ber kokken veie det.
 * Strukturerte forberedelser/tilbereding brukes når de finnes, ellers den flate `steps`-lista.
 * `candidateId` (valgfri) henter i tillegg admin-beskjedene fra forrige vurderingsrunde (ADR 0160)
 * via `stores.adminInstructions`, så de flettes inn i prompten ved re-kjøring.
 */
export async function recipeGuidedStepContext(
  recipe: Pick<
    Recipe,
    "title" | "ingredients" | "removedIngredientIds" | "preparationSteps" | "cookingSteps" | "steps"
  >,
  stores: Pick<
    PipelineStores,
    "ingredients" | "adminInstructions" | "usedStepDraft" | "stepRevision"
  >,
  candidateId?: string,
): Promise<GuidedStepGenerationContext> {
  const ingredients = (await stepLines(recipe.ingredients, stores)).map(
    ({ line, ingredient }, position) => {
      const { name, details } = presentIngredientLine(line, ingredient.canonicalName);
      const { displayQuantity, displayUnit } = measuredAmount(line) ?? {};
      // Samme mål som leseren får: ½ ts natron, ikke 2,3 g.
      const measure = practicalMeasure(line, ingredient);
      const amount = measure
        ? `${fractionText(measure.quantity) ?? Number(measure.quantity.toFixed(measure.quantity < 10 ? 2 : 0))} ${measure.unit}`
        : displayQuantity !== undefined &&
          `${quantityText(displayQuantity, line.displayQuantityMin)} ${line.countedUnit ?? displayUnit}`;
      return {
        position,
        name,
        ...(amount ? { amount } : {}),
        ...(details !== undefined ? { details } : {}),
        ...(line.optional ? { optional: true } : {}),
      };
    },
  );
  const freeformSteps = freeformStepsOf(recipe);
  const isTextFixed = await isDraftText(recipe, stores, candidateId);
  const revision =
    isTextFixed || candidateId === undefined
      ? undefined
      : await stores.stepRevision?.load(candidateId);
  const adminInstructions = isTextFixed ? [] : await loadAdminInstructionLines(stores, candidateId);
  const removed = await namedIngredients(recipe.removedIngredientIds ?? [], stores);
  return {
    recipeTitle: recipe.title,
    ingredients,
    freeformSteps,
    ...(isTextFixed ? { isTextFixed } : {}),
    ...(removed.length > 0 ? { removedIngredients: removed.map(({ name }) => name) } : {}),
    ...(adminInstructions.length > 0 ? { adminInstructions } : {}),
    ...(revision ? { revision } : {}),
  };
}

/** Fremgangsmåten som fritekst, slik stegene lages av den. */
const freeformStepsOf = ({
  preparationSteps,
  cookingSteps,
  steps,
}: Pick<Recipe, "preparationSteps" | "cookingSteps" | "steps">): string[] =>
  preparationSteps.length > 0 || cookingSteps.length > 0
    ? [...preparationSteps, ...cookingSteps]
    : steps;

/** Er teksten et ferdig utkast som skal brukes ordrett? Er den endret etter utkastet, gjelder ikke utkastet lenger. */
export async function isDraftText(
  recipe: Pick<Recipe, "preparationSteps" | "cookingSteps" | "steps">,
  stores: Pick<PipelineStores, "usedStepDraft">,
  candidateId: string | undefined,
): Promise<boolean> {
  const drafted = candidateId && (await stores.usedStepDraft?.(candidateId));
  return !!drafted && JSON.stringify(drafted) === JSON.stringify(freeformStepsOf(recipe));
}

/** Ingredienslinjene med ingrediensen de viser til. Ukjente får id-en som navn. */
async function stepLines(
  ingredients: readonly RecipeIngredient[],
  stores: Pick<PipelineStores, "ingredients">,
): Promise<StepLine[]> {
  return Promise.all(
    ingredients.map(async (line) => ({
      line,
      ingredient: (await stores.ingredients.getById(line.ingredientId)) ?? {
        canonicalName: line.ingredientId,
      },
    })),
  );
}

/** Ingrediensene med navn, i samme rekkefølge. */
async function namedIngredients(
  ingredientIds: readonly string[],
  stores: Pick<PipelineStores, "ingredients">,
): Promise<{ ingredientId: string; name: string }[]> {
  return Promise.all(
    ingredientIds.map(async (ingredientId) => ({
      ingredientId,
      name: (await stores.ingredients.getById(ingredientId))?.canonicalName ?? ingredientId,
    })),
  );
}

/**
 * Admin-beskjedene for en kandidat som ferdig formaterte prompt-linjer (ADR 0160). Tom liste uten
 * port/kandidat-id, og ved lesefeil: beskjedene er VEILEDNING – de skal aldri velte selve steget.
 */
async function loadAdminInstructionLines(
  stores: Pick<PipelineStores, "adminInstructions">,
  candidateId: string | undefined,
): Promise<string[]> {
  if (stores.adminInstructions === undefined || candidateId === undefined) return [];
  try {
    return formatAgentInstructionLines(await stores.adminInstructions.listFor(candidateId));
  } catch {
    return [];
  }
}

/**
 * Steg 13: utstyr/veiledede steg (ADR 0052 / ADR 0064) – explained → equipped. KI-steg
 * (guided-step-generation): agenten skriver fremgangsmåten som STRUKTURERTE `RecipeStep` med utstyr og
 * ingrediensreferanser på posisjon. Koden legger til «finn frem»-stegene og rydder i det som ikke skal med
 * (`completeGeneratedSteps`). Svaret valideres mot `RecipeStepGenerationResult` BUNDET til rettens ingredienslinjer
 * (posisjoner utenfor området avvises). Ved suksess utledes en komplett utstyrsliste deterministisk
 * fra stegene og skrives tilbake på oppskriften (`recipe.equipment`); de strukturerte stegene lagres
 * som egen artefakt av CLI-en.
 */
export async function runEquipStep(
  candidate: RecipeCandidate,
  recipe: Recipe,
  client: ModelClient,
  stores: PipelineStores,
): Promise<
  StepResult<{ recipe: Recipe; result: RecipeStepGenerationResult; flowProblems: string[] }>
> {
  const context = await recipeGuidedStepContext(recipe, stores, candidate.id);
  const generation = await generateGuidedSteps(context, client);
  if (!generation.data) {
    const halted = await haltCandidate(
      candidate,
      generation.run.errors.join("; ") || "Veiledede steg validerte ikke.",
      stores,
    );
    return { candidate: halted, run: generation.run, outcome: "halted" };
  }
  const timestamp = nowOf(stores)().toISOString();
  const written = context.isTextFixed
    ? generation.data.steps.map(({ sensoryCue: _cue, ...step }) => step)
    : generation.data.steps;
  // Rekkefølgen er til hjelp i matlagingen, men aldri et krav: henger den ikke sammen, kjøres oppskriften uten den. Den
  // kontrolleres slik agenten skrev den, for `completeGeneratedSteps` tar bort henvisninger til steg som ikke finnes.
  const lines = await stepLines(recipe.ingredients, stores);
  const steps = completeGeneratedSteps(withUsableFlow(written), lines);
  const quantityProblems = stepQuantityProblems(
    recipe.ingredients,
    steps,
    (position) => lines[position]?.ingredient.canonicalName ?? `Linje ${position}`,
  );
  if (quantityProblems.length > 0) {
    const halted = await haltCandidate(
      candidate,
      `Mengdene i stegene stemmer ikke med ingredienslinjene. ${quantityProblems.join(" ")}`,
      stores,
    );
    return { candidate: halted, run: generation.run, outcome: "halted" };
  }
  const result = { ...generation.data, steps };
  const updatedRecipe = validateOrThrow(
    Recipe,
    {
      ...recipe,
      equipment: gatheredEquipment(result.steps),
      // Lagre de strukturerte stegene som AUTORITATIV steg-representasjon (ADR 0104): visning +
      // matlagingsmodus viser dem gruppert i faser med utstyr per steg. Tidligere ble de forkastet
      // etter at utstyrslista var utledet.
      structuredSteps: result.steps,
      updatedAt: timestamp,
    },
    "Recipe",
  );
  const advanced = await advanceCandidate(
    candidate,
    "equipped",
    { provenanceRunIds: [...candidate.provenanceRunIds, generation.run.id] },
    stores,
  );
  return {
    candidate: advanced,
    run: generation.run,
    outcome: "advanced",
    data: { recipe: updatedRecipe, result, flowProblems: stepFlowProblems(written) },
  };
}

/**
 * Rettens samlede confidence for publiserings-gaten: den LAVESTE delskår-confidence-en (svakeste
 * ledd). Mangler skårer helt, er confidence 0 (gaten holder retten tilbake). Bevisst konservativ –
 * en rett skal ikke auto-publiseres på et tynt eller ufullstendig vurderingsgrunnlag.
 */
export function recipeOverallConfidence(scores: readonly Score[]): number {
  if (scores.length === 0) return 0;
  return Math.min(...scores.map((score) => score.confidence));
}

/**
 * Bygger evidenspakke-oppsummeringen skeptikeren (ADR 0030) skal angripe: kilde, skårer (med
 * confidence, delskårer og forbehold) og begge forklaringene. Bygges deterministisk fra foreliggende
 * artefakter – skeptikeren henter ingen nye kilder, kun vurderer det som ligger her.
 * `adminInstructions` (ADR 0160, valgfri) legger til admins beskjeder fra forrige vurderingsrunde,
 * så skeptikeren kan kontrollere at de faktisk er fulgt i denne kjøringen.
 */
export function recipeSkepticEvidenceSummary(
  recipe: Pick<Recipe, "source" | "adaptation">,
  scores: readonly Score[],
  explanation: Explanation,
  adminInstructions: readonly string[] = [],
  ingredientLines: readonly string[] = [],
  method: {
    instructions: readonly string[];
    equipment: readonly string[];
    signals: readonly string[];
    flow: readonly string[];
  } = {
    instructions: [],
    equipment: [],
    signals: [],
    flow: [],
  },
): string {
  const lines = [
    `Kilde: ${recipe.source.title}${recipe.source.sourceRecordId ? ` (${recipe.source.sourceRecordId})` : ""}.`,
    "",
    "Skårer:",
    recipeAssessmentSummary(scores),
    "",
    `Forklaring (kort): ${explanation.shortText}`,
    `Forklaring (teknisk): ${explanation.technicalText}`,
  ];
  if (explanation.caveats.length > 0) {
    lines.push(`Forbehold: ${explanation.caveats.join(" | ")}`);
  }
  if (ingredientLines.length > 0) {
    lines.push(
      "",
      "Ingredienslinjene (posisjon i klammer) med kildelinjen – kontroller at ingrediensen er den kilden mener:",
      ...ingredientLines,
    );
  }
  if (recipe.adaptation) {
    lines.push(
      "",
      "Avtalte avvik fra kilden. De er kontrollert og er ikke feil, men meld fra hvis linjene eller stegene ikke følger dem:",
      ...describeAdaptation(recipe.adaptation).map(({ text }) => `- ${text}`),
    );
  }
  if (method.instructions.length > 0) {
    lines.push(
      "",
      "Fremgangsmåten slik leseren ser den:",
      ...method.instructions.map((text, index) => `${index + 1}. ${text}`),
      `Utstyrsoversikten: ${method.equipment.join(", ") || "tom"}.`,
    );
  }
  if (method.flow.length > 0) {
    lines.push(
      "",
      "Rekkefølgen appen bruker til å foreslå noe i ventetiden (leseren ser den ikke):",
      ...method.flow.map((text, index) => `${index + 1}. ${text}`),
    );
  }
  if (method.signals.length > 0) {
    lines.push(
      "",
      "Automatiske merker for arbeidsflyten (tips, ikke feil – vurder hvert av dem):",
      ...method.signals.map((signal) => `- ${signal}`),
    );
  }
  if (adminInstructions.length > 0) {
    lines.push(
      "",
      "Beskjeder fra redaksjonen (forrige vurderingsrunde) – kontroller at de er fulgt:",
      ...adminInstructions.map((instruction) => `- ${instruction}`),
    );
  }
  return lines.join("\n");
}

/** Alt skeptikeren får se. Samme for prompten kjøringen skriver til fil, og for steget som kjører den. */
export async function recipeSkepticContext(
  candidateId: string,
  recipe: Recipe,
  scores: readonly Score[],
  explanation: Explanation,
  stores: Pick<PipelineStores, "ingredients" | "adminInstructions">,
): Promise<SkepticReviewContext> {
  return {
    subjectType: "recipe",
    subjectDescription: recipeSubjectDescription(recipe),
    evidenceSummary: recipeSkepticEvidenceSummary(
      recipe,
      scores,
      explanation,
      await loadAdminInstructionLines(stores, candidateId),
      await skepticIngredientLines(recipe, stores),
      {
        instructions: recipeInstructionTexts(recipe),
        equipment: recipe.equipment,
        signals: await recipeWorkflowSignals(recipe, stores),
        flow: describeStepFlow(recipe.structuredSteps ?? []),
      },
    ),
  };
}

/** Merkene for arbeidsflyten i stegene oppskriften har nå. */
export async function recipeWorkflowSignals(
  recipe: Pick<Recipe, "ingredients" | "structuredSteps">,
  stores: Pick<PipelineStores, "ingredients">,
): Promise<string[]> {
  return workflowSignals(
    recipe.structuredSteps ?? [],
    (await stepLines(recipe.ingredients, stores)).map(({ line, ingredient }) => ({
      ...line,
      name: ingredient.canonicalName.toLowerCase(),
    })),
  );
}

/**
 * Linjene slik skeptikeren trenger dem for å se om en ingrediens er feil (#787): posisjonen, navnet linjen
 * er koblet til, og kildens egne ord. Koblinger en uavhengig kontroll har bekreftet, er merket.
 */
export async function skepticIngredientLines(
  recipe: Pick<Recipe, "ingredients">,
  stores: Pick<PipelineStores, "ingredients">,
): Promise<string[]> {
  const named = await namedIngredients(
    recipe.ingredients.map(({ ingredientId }) => ingredientId),
    stores,
  );
  return recipe.ingredients.map((line, position) =>
    [
      `[${position}] ${named[position]!.name}`,
      ...(line.note ? [`(${line.note})`] : []),
      // Eldre oppskrifter er laget før linjene viste til kilden, så dette betyr ikke at kilden mangler den.
      line.sourceLines
        ? `← «${line.sourceLines.join("», «")}»`
        : "← kildelinjen er ikke registrert",
      ...(line.confirmedIngredientId === line.ingredientId ? ["[koblingen er kontrollert]"] : []),
    ].join(" "),
  );
}

/** Det kontrollen fant at er tungvint med fremgangsmåten. */
export const workflowFindings = ({
  criticalFindings,
  noncriticalFindings,
}: Pick<SkepticReview, "criticalFindings" | "noncriticalFindings">): string[] =>
  [...criticalFindings, ...noncriticalFindings]
    .filter(({ category }) => category === "arbeidsflyt")
    .map(({ detail }) => detail);

export interface ReviewStepData {
  skepticReview: SkepticReview;
  decision: PublicationDecision;
  /** Oppskriften – med skårer påført og status `published` NÅR gaten slapp den gjennom. */
  recipe: Recipe;
  published: boolean;
}

/**
 * Linjene skåringen ikke får med fordi mengden ikke kan regnes om til gram (#582). Hele krydder som tas
 * ut før servering, og urter i blader trenger ikke vekt (ADR 0190 pkt. 8, ADR 0184 pkt. 19). Ukjente ingredienser har sin egen vei
 * (ADR 0180), og eksempeldata publiseres aldri.
 */
function missingWeightLines(
  recipe: Recipe,
  { recipesById, ingredientsById }: ScoringBasis,
): MissingWeightLine[] {
  if (recipe.isExampleData) return [];
  const unresolved = unresolvedWeightLines(recipe, { recipesById, ingredientsById });
  const coatingUndecided = undecidedCoatingPosition(recipe, ingredientsById) !== undefined;
  return unresolved.flatMap((line) => {
    const ingredient = ingredientsById.get(line.ingredientId);
    if (line.uncounted !== undefined || ingredient === undefined) return [];
    // Mangler bare spiselig andel, og linjen får saken `uncertain_edible_weight`, trengs ikke én til. En
    // linje i volum eller i en underoppskrift får ikke den saken, så den må meldes her.
    const own = line.subRecipeId === undefined ? recipe.ingredients[line.linePosition] : undefined;
    if (
      line.reason === "missing_edible_fraction" &&
      own !== undefined &&
      needsEdibleWeightDecision(own, ingredient)
    ) {
      return [];
    }
    // Det samme gjelder ris og pasta som kan være målt før eller etter koking (`uncertain_cooked_amount`, #932).
    if (own !== undefined && needsMeasuredFormDecision(own, ingredient)) return [];
    // Panering uten kjent mengde (#869): saken hører til linjen som mangler vekt, eller til paneringen selv.
    if (
      line.reason === "missing_coating_amount" &&
      ((own !== undefined && coatingUndecided) ||
        unresolved.some(
          (other) =>
            other.reason !== "missing_coating_amount" && other.subRecipeId === line.subRecipeId,
        ))
    ) {
      return [];
    }
    return [
      {
        linePosition: line.linePosition,
        ingredientId: line.ingredientId,
        ingredientName: ingredient.canonicalName,
        missing: line.reason === "missing_density" ? "density" : "piece",
        ...(line.subRecipeId !== undefined
          ? { subRecipeTitle: recipesById.get(line.subRecipeId)?.title ?? line.subRecipeId }
          : {}),
      },
    ];
  });
}

/**
 * Steg 14 (siste i vurderingshalvdelen): skeptiker + publiseringsgate (ADR 0052 / ADR 0065) –
 * `equipped → reviewed`, deretter `reviewed → published` eller `reviewed → needs_review`.
 *
 * To deler: (1) en KI-skeptiker (`runSkepticReview`, ADR 0030) angriper evidenspakken og kan sette
 * publiseringsblokkere, og (2) den DETERMINISTISKE publiserings-gaten (`evaluatePublication`,
 * ADR 0022) avgjør forutsigbart om retten kan publiseres – krever kilde, ikke-eksempeldata, begge
 * forklaringene og ingen åpne røde flagg. For OPPSKRIFTER er confidence-gulvet AV (ADR 0093/0094): en
 * levedyktig rett publiseres også med tynt grunnlag (per-dimensjon «Ikke vurdert»-visning + rangeres
 * sist bærer ærligheten), men en rett HELT uten beregnet skår auto-publiseres ikke (→ needs_review).
 * Gaten er KODE, ikke KI, så selve publiseringsbeslutningen er reproduserbar.
 *
 * Kandidaten avanseres ALLTID til `reviewed` (gjennomgangen er gjort). Slipper gaten retten gjennom,
 * påføres skårene oppskriften, status settes til `published`, og kandidaten går `reviewed → published`.
 * Ellers går den `reviewed → needs_review` (manuell oppfølging). Steget forkaster ALDRI automatisk –
 * en skeptiker-«fail» betyr som regel «trenger bedre kilder», ikke at retten er ugyldig (ADR 0065).
 */
export async function runReviewStep(
  candidate: RecipeCandidate,
  recipe: Recipe,
  scores: readonly Score[],
  explanation: Explanation,
  client: ModelClient,
  stores: PipelineStores,
): Promise<StepResult<ReviewStepData>> {
  const skeptic = await runSkepticReview(
    await recipeSkepticContext(candidate.id, recipe, scores, explanation, stores),
    client,
  );
  if (!skeptic.data) {
    const halted = await haltCandidate(
      candidate,
      skeptic.run.errors.join("; ") || "Skeptiker-gjennomgangen validerte ikke.",
      stores,
    );
    return { candidate: halted, run: skeptic.run, outcome: "halted" };
  }

  // Er arbeidsflyten tungvint, skrives stegene på nytt før noe annet vurderes. Bare én gang: består funnene, følger de
  // med som vanlige merknader, så en uenighet mellom to agenter aldri blir en løkke. Et ferdig utkast endres ikke her.
  const findings = workflowFindings(skeptic.data);
  if (
    findings.length > 0 &&
    stores.stepRevision &&
    !(await stores.stepRevision.load(candidate.id)) &&
    !(await isDraftText(recipe, stores, candidate.id))
  ) {
    await stores.stepRevision.save(candidate.id, {
      previousSteps: recipeInstructionTexts(recipe),
      findings,
    });
    const returned = await advanceCandidate(
      candidate,
      "explained",
      { provenanceRunIds: [...candidate.provenanceRunIds, skeptic.run.id] },
      stores,
    );
    return { candidate: returned, run: skeptic.run, outcome: "returned" };
  }

  // Deterministiske review-issues (ADR 0102/0103): formbaserte problemer på ingredienslinjene
  // (valgfri ingrediens, uspesifisert mengde, mengde i fritekstnotat) som skal stoppe publisering og
  // rutes til admin-review. Persisteres som pipeline-OUTPUT (fil-artefakt) og mates inn i gaten.
  const detectedAt = nowOf(stores)().toISOString();

  // Datadrevne dekningshull + sammensatt-deteksjon (ADR 0075/0102/0111): for hver ingredienslinje slår
  // vi opp ingrediensen og dens bevis (miljø/pris/velferd) og om navnet matcher en KJENT oppskrift.
  // Oppslagene skjer HER (pipeline-laget med stores); de rene detektorene tar bare fakta inn. KUN
  // relevante linjer flagges (animalsk for velferd; reell ingrediens + aktiv kilde for miljø/pris).
  const welfareLines: WelfareCoverageLine[] = [];
  const nutritionLines: DataCoverageLine[] = [];
  const environmentLines: DataCoverageLine[] = [];
  let hasClimateLine = false;
  const priceLines: DataCoverageLine[] = [];
  const compositeLines: CompositeIngredientLine[] = [];
  const uncertainMatchLines: UncertainIngredientMatchLine[] = [];

  // Datalån (ADR 0130/0131): en låntaker uten egen næring får den fra en utlåner, og skåringen union-er
  // det inn. `missing_nutrition`-detektoren må kjenne de SAMME lånene, ellers gir den en falsk «mangler
  // næring»-review for en ingrediens skåringen faktisk dekker (Codex P2 på PR #440).
  const borrowedNutrition = await recipeBorrowedNutrition(recipe, stores);

  // Usikker-match-deteksjon (ADR 0118): kanoniseringens treff per linje, uten koblingene som er bekreftet.
  // Tomt artefakt (eldre kandidat / smal test uten porten) ⇒ ingen usikker-match-deteksjon.
  const matchByLinePosition = unconfirmedLineMatches(
    recipe.ingredients,
    (await stores.canonicalizations?.listFor(candidate.id)) ?? [],
  );

  // Kjente oppskriftstitler (eksakt tittelnøkkel → original tittel) for sammensatt-deteksjon. Fil-
  // korpus-porten returnerer hele (begrensede) lista; vi nøkler den på `normalizeTitleKey`.
  const knownRecipeTitleKeys = new Map<string, string>();
  const knownRecipeIdByTitleKey = new Map<string, string>();
  for (const known of await stores.corpus.findComparableRecipes("", [])) {
    const titleKey = normalizeTitleKey(known.title);
    knownRecipeTitleKeys.set(titleKey, known.title);
    knownRecipeIdByTitleKey.set(titleKey, known.recipeId);
  }
  const priceLookupAvailable = typeof stores.evidence.priceFor === "function";
  // Samme kildedyr-utvidelse som skåringen (DB foran seedet), ellers gir et kildedyr som bare finnes i
  // databasen en falsk «mangler velferd» her mens skåren har velferd.
  const resolveWelfare = await activeWelfareResolver(stores);
  const subRecipesById = await resolveSubRecipes(recipe, stores);
  const closedGaps = await closedGapsInRecipe(recipe, stores);

  for (const [linePosition, line] of recipe.ingredients.entries()) {
    // Koblet til en underoppskrift (ADR 0120): skårene bruker råvarene der, ikke plassholderens data.
    // Mangler noe i den vekt, fanges det av `missingWeightLines` (#748).
    if (line.subRecipeId !== undefined && subRecipesById.has(line.subRecipeId)) continue;
    const ingredient = await stores.ingredients.getById(line.ingredientId);

    // Bevis samles én gang per linje og deles av detektorene + kcal-faktaene.
    const [nutrition, environment, welfare, price] = [
      await stores.evidence.nutritionFor(line.ingredientId),
      await stores.evidence.environmentFor(line.ingredientId),
      resolveWelfare(line.ingredientId, await stores.evidence.welfareFor(line.ingredientId)),
      priceLookupAvailable ? await stores.evidence.priceFor!(line.ingredientId) : [],
    ];
    const isOpenGap = (dimension: IngredientGapDimension) =>
      !closedGaps.has(gapDimensionKey(line.ingredientId, dimension));

    // Velferd: KUN animalske linjer, og «dekket» = har SKÅRBART velferdsbevis (samme krav som
    // welfareScoreV1) – ellers kunne et ikke-skårbart bevis skjult et hull skåren fortsatt mangler.
    const welfareRelevant =
      ingredient !== undefined && isWelfareRelevant(ingredient) && isOpenGap("welfare");
    const hasWelfareEvidence = welfareRelevant
      ? welfare.some((evidence) => isScorableWelfareEvidence(evidence, line.ingredientId))
      : false;
    welfareLines.push({
      ingredientId: line.ingredientId,
      linePosition,
      welfareRelevant,
      hasWelfareEvidence,
    });

    // Næring/miljø/pris: relevant = reell (ikke-eksempel) ingrediens. «source-active»-gaten legges på etterpå.
    const realIngredient = ingredient !== undefined && !ingredient.isExampleData;
    nutritionLines.push({
      ingredientId: line.ingredientId,
      linePosition,
      relevant: realIngredient && isOpenGap("nutrition"),
      // Datalån teller som næringsdekning (ADR 0130/0131) – konsistent med skåringen og gaten.
      hasEvidence: nutrition.length > 0 || borrowedNutrition.has(line.ingredientId),
    });
    hasClimateLine ||= hasClimateValue(environment, line.ingredientId);
    environmentLines.push({
      ingredientId: line.ingredientId,
      linePosition,
      relevant: realIngredient && isOpenGap("environment"),
      hasEvidence: hasEnvironmentCoverage(environment, line.ingredientId),
    });
    priceLines.push({
      ingredientId: line.ingredientId,
      linePosition,
      relevant: realIngredient && priceLookupAvailable && isOpenGap("price"),
      hasEvidence: findPricePerGram(price, line.ingredientId) !== undefined,
    });

    // Sammensatt: matcher ingrediensens kanoniske navn tittelen (eksakt) på en kjent oppskrift?
    compositeLines.push({
      ingredientId: line.ingredientId,
      linePosition,
      ingredientName: ingredient?.canonicalName ?? line.ingredientId,
      matchedRecipeTitle: ingredient
        ? knownRecipeTitleKeys.get(normalizeTitleKey(ingredient.canonicalName))
        : undefined,
      matchedRecipeId: ingredient
        ? knownRecipeIdByTitleKey.get(normalizeTitleKey(ingredient.canonicalName))
        : undefined,
    });

    // Usikker match: ble denne LINJEN (per posisjon) matchet til en eksisterende kanonisk ingrediens
    // med lav confidence? (Eksempeldata-retter hoppes over – samme støy-hensyn som de andre detektorene.)
    const lineMatch = recipe.isExampleData ? undefined : matchByLinePosition.get(linePosition);
    if (lineMatch !== undefined) {
      uncertainMatchLines.push({
        ingredientId: line.ingredientId,
        linePosition,
        matchedIngredientName: ingredient?.canonicalName ?? line.ingredientId,
        mergeConfidence: lineMatch.mergeConfidence,
        mergeReason: lineMatch.mergeReason,
        reviewFlags: lineMatch.reviewFlags,
        ...(line.sourceLines ? { sourceLines: line.sourceLines } : {}),
      });
    }
  }

  // «source-active»-gate: flagg manglende miljø/pris BARE når kilden faktisk gir data for retten (minst
  // én linje har bevis). Da unngår vi å oversvømme køen når en datakilde ikke er koblet på i det hele
  // tatt – men flagger de reelle hullene når dekningen er delvis. Eksempeldata-retter hoppes helt over.
  const recipeIsExample = recipe.isExampleData;
  const nutritionSourceActive = !recipeIsExample && nutritionLines.some((l) => l.hasEvidence);
  const environmentSourceActive = !recipeIsExample && hasClimateLine;
  const priceSourceActive = !recipeIsExample && priceLines.some((l) => l.hasEvidence);
  const gatedNutritionLines = nutritionLines.map((l) => ({
    ...l,
    relevant: l.relevant && nutritionSourceActive,
  }));
  const gatedEnvironmentLines = environmentLines.map((l) => ({
    ...l,
    relevant: l.relevant && environmentSourceActive,
  }));
  const gatedPriceLines = priceLines.map((l) => ({
    ...l,
    relevant: l.relevant && priceSourceActive,
  }));

  // kcal-skalering (oppskriftsnivå): energidekning fra det deterministiske faktabaserte næringssteget.
  // `hasAnyKcalEvidence` utledes fra RÅ næringsbevis (alle linjer), IKKE fra `energyPerServing.kcal` –
  // sistnevnte teller bare masse-løste linjer, så kcal-bevis som KUN ligger på en masse-uløst linje
  // (f.eks. ml/stk uten tetthet/standardvekt) ville ellers ikke telle, og advarselen ville utebli
  // nettopp i tilfellet den skal fange: energidata finnes, men skalering er umulig pga. manglende masse
  // (Codex P2, #297).
  //
  // Grunnlaget er det samme som skåringens, med datalån og underoppskrifter. Ellers sier advarselen at
  // en ingrediens mangler kalorier, mens helseskåren har den med (#750).
  const scoringBasis = await loadScoringBasis(recipe, stores, detectedAt);
  const nutrients = estimateRecipeNutrientsPerServing({
    recipe,
    ...scoringBasis,
    notApplicableIngredientIds: closedGapIngredientIds(stores.closedGaps ?? new Set(), "nutrition"),
  });
  const kcalEntry = nutrients.energyPerServing.kcal;
  const hasAnyKcalEvidence =
    !recipeIsExample &&
    scoringBasis.distinctIds.some(
      (id) =>
        findNutrientValue(scoringBasis.evidenceByIngredientId.get(id) ?? [], id, "kcal") !==
        undefined,
    );
  const kcalFacts: KcalScalingFacts = {
    hasAnyKcalEvidence,
    scalable: energyBaseForScaling(nutrients) !== null,
    contributingLines: kcalEntry?.contributingLines ?? 0,
    resolvedLines: nutrients.resolvedLines - (kcalEntry?.notApplicableLines ?? 0),
    unresolvedMassLines: nutrients.coverageBasis.unresolvedMassLines.filter(
      (line) => !isNegligibleMassLine(line),
    ).length,
  };

  // Utstyrsdeteksjonen (ADR 0154) skal se TILBEREDINGS-/forberedelsestrinnene: «finn frem»-stegene
  // lister alt utstyr og ville maskert både «ubrukt» og «mangler på lista». Strukturerte steg (ADR
  // 0104) er autoritative når de finnes; ellers den flate steg-lista.
  const instructions = instructionSteps(recipe.structuredSteps ?? []);
  const equipmentStepTexts =
    instructions.length > 0 ? instructions.map((step) => step.text) : recipe.steps;
  const uncertainMatches = detectUncertainIngredientMatchReviewIssues(
    candidate.id,
    uncertainMatchLines,
    detectedAt,
  );
  const ingredientNames = await namedIngredients(
    recipe.ingredients.map(({ ingredientId }) => ingredientId),
    stores,
  );
  const detectedReviewIssues = openedAfterRefetch(candidate, [
    ...detectMissingServingsReviewIssues(candidate.id, recipe, detectedAt),
    ...detectMissingWeightReviewIssues(
      candidate.id,
      recipe.ingredients,
      missingWeightLines(recipe, scoringBasis),
      detectedAt,
    ),
    ...detectUncertainEdibleWeightReviewIssues(
      candidate.id,
      recipe,
      scoringBasis.ingredientsById,
      detectedAt,
    ),
    ...detectUncertainCookedAmountReviewIssues(
      candidate.id,
      recipe,
      scoringBasis.ingredientsById,
      detectedAt,
    ),
    ...detectUncertainCoatingReviewIssues(
      candidate.id,
      recipe,
      scoringBasis.ingredientsById,
      detectedAt,
    ),
    ...detectRecipeShapeReviewIssues(candidate.id, recipe.ingredients, detectedAt),
    ...detectEquipmentReviewIssues(
      candidate.id,
      recipe.equipment,
      equipmentStepTexts,
      detectedAt,
      deriveRecipeEquipment(instructions),
    ),
    ...detectUnusedIngredientReviewIssues(
      candidate.id,
      recipe.ingredients,
      recipe.structuredSteps,
      detectedAt,
    ),
    ...detectRemovedIngredientInStepsReviewIssues(
      candidate.id,
      await namedIngredients(recipe.removedIngredientIds ?? [], stores),
      ingredientNames,
      recipe.structuredSteps?.length
        ? recipe.structuredSteps.map((step) => step.text)
        : [...recipe.preparationSteps, ...recipe.cookingSteps, ...recipe.steps],
      detectedAt,
    ),
    ...detectPrepCookInconsistencyReviewIssues(
      candidate.id,
      recipe.structuredSteps,
      detectedAt,
      recipe.ingredients,
    ),
    ...detectContainerInconsistencyReviewIssues(candidate.id, recipe.structuredSteps, detectedAt),
    ...detectMissingWelfareReviewIssues(candidate.id, welfareLines, detectedAt),
    ...detectMissingNutritionReviewIssues(candidate.id, gatedNutritionLines, detectedAt),
    ...detectMissingEnvironmentReviewIssues(candidate.id, gatedEnvironmentLines, detectedAt),
    ...detectMissingPriceReviewIssues(candidate.id, gatedPriceLines, detectedAt),
    ...detectCompositeIngredientReviewIssues(candidate.id, compositeLines, detectedAt),
    ...uncertainMatches,
    ...detectSuspectedMismatchReviewIssues(
      candidate.id,
      [...skeptic.data.criticalFindings, ...skeptic.data.noncriticalFindings],
      recipe.ingredients,
      new Set(uncertainMatches.flatMap(({ linePosition }) => linePosition ?? [])),
      detectedAt,
    ),
    ...detectMissingFryingFatReviewIssues(
      candidate.id,
      ingredientNames.map(({ name }) => name),
      recipe.structuredSteps,
      detectedAt,
    ),
    ...detectMissingKcalScalingReviewIssues(candidate.id, kcalFacts, detectedAt),
    ...(recipeIsExample
      ? []
      : detectUnreviewedPortionsReviewIssues(
          candidate.id,
          recipePortionProblems(
            recipe,
            portionNumbersOf(
              recipe,
              nutrients,
              scoringBasis.ingredientsById,
              scoringBasis.evidenceByIngredientId,
            ),
            scoringBasis.ingredientsById,
          ),
          detectedAt,
        )),
  ]);
  // En avvist advarsel som finnes på nytt, forblir avvist (ADR 0193) – ellers ville den holdt
  // oppskriften igjen ved hver kjøring. Avvik Dev har registrert, finner ikke kjøringen selv (#881).
  const reviewIssues = stores.reviewIssues
    ? await withRegisteredIssues(candidate, recipe, detectedReviewIssues, stores.reviewIssues)
    : detectedReviewIssues;
  if (stores.reviewIssues) {
    await stores.reviewIssues.save(candidate.id, reviewIssues);
  }
  // Samme publiseringsregel for alle (ADR 0193): alle åpne problemer holder igjen, også advarsler,
  // unntatt datahull systemet løser selv (de sjekkes levende ved «Gjør synlig», ADR 0190).
  const deterministicBlockers = openBlockerIssues(reviewIssues).map((issue) =>
    reviewIssueGateLabel(issue),
  );

  const decision = evaluatePublication({
    hasSource: Boolean(recipe.source),
    hasServingRole: hasServingRole(recipe),
    // Eksempeldata-sjekken må dekke BÅDE oppskriften OG skårene: recipeScoresV2 propagerer en
    // ingrediens' isExampleData ut på skåren, så en ekte rett kan ha eksempeldata-skårer. Slike
    // skårer skal aldri publiseres (CLAUDE.md: published ≠ eksempeldata). (Codex P2, PR #159.)
    isExampleData: recipe.isExampleData || scores.some((score) => score.isExampleData),
    confidence: recipeOverallConfidence(scores),
    // ADR 0093/0094: en levedyktig rett publiseres også med tynt grunnlag – confidence-gulvet
    // BLOKKERER ikke (ærligheten ligger i per-dimensjon «Ikke vurdert»-visning + at uskårede rangeres
    // sist). Men en rett HELT uten beregnet skår auto-publiseres ikke (ingenting å vise) → manuell kø.
    enforceConfidenceFloor: false,
    hasComputedScore: scores.length > 0,
    skepticStatus: skeptic.data.status,
    skepticPublishBlockers: skeptic.data.publishBlockers.length,
    hasShortExplanation: explanation.shortText.length > 0,
    hasTechnicalExplanation: explanation.technicalText.length > 0,
    deterministicBlockers,
  });

  // Gjennomgangen er gjort: alltid equipped → reviewed.
  const reviewed = await advanceCandidate(
    candidate,
    "reviewed",
    { provenanceRunIds: [...candidate.provenanceRunIds, skeptic.run.id] },
    stores,
  );

  if (decision.status === "publish") {
    const timestamp = nowOf(stores)().toISOString();
    const publishedRecipe = validateOrThrow(
      Recipe,
      { ...recipe, scores: [...scores], status: "published", updatedAt: timestamp },
      "Recipe",
    );
    const published = await advanceCandidate(reviewed, "published", {}, stores);
    return {
      candidate: published,
      run: skeptic.run,
      outcome: "advanced",
      data: { skepticReview: skeptic.data, decision, recipe: publishedRecipe, published: true },
    };
  }

  const needsReview = await advanceCandidate(reviewed, "needs_review", {}, stores);
  return {
    candidate: needsReview,
    run: skeptic.run,
    outcome: "advanced",
    data: { skepticReview: skeptic.data, decision, recipe, published: false },
  };
}
