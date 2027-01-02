import "server-only";
import { createHash, randomUUID } from "node:crypto";
import {
  acceptsReviewDecision,
  canRefetchCandidate,
  canRescoreCandidate,
  currentRecipeReviewDecisions,
  bindPayloadToLine,
  cookingWaterPayload,
  DecidedCookingWater,
  edibleWeightPayload,
  LineEdibleWeight,
  holdsPublication,
  matchChoicePayload,
  pendingReviewIssues,
  planReviewResolutions,
  PortionDecision,
  knownSourceServings,
  portionDecisionProblem,
  resolutionAppliesToIssue,
  rewritesSteps,
  SourceCorrection,
  sourceCorrectionPayload,
  withPortionDecision,
  type Recipe,
  type RecipeReviewDecision,
  type ReviewIssue,
  type ReviewResolution,
  bindCoatingRoles,
  CoatingAssignment,
  lineIsMeasuredCooked,
} from "@etisk-mat/domain";
import type {
  ProposedRecipeResolution,
  RecipeIssuePort,
  RecipeIssueRecipe,
  RecipeIssueView,
  RecipePortionBasis,
} from "@etisk-mat/agent-api";
import {
  ediblePartFor,
  portionFactsOf,
  recipePortionProblems,
  type SnapshotPieceWeights,
  withStoredAndReserveWeights,
} from "@etisk-mat/matvaretabellen";
import { crawlableRecipePage } from "@etisk-mat/recipe-crawler";
import {
  candidateById,
  loadCandidateIngredientNames,
  loadCandidateRecipe,
  loadCandidateSourceIngredientLines,
  loadCandidateSourceSteps,
  type CandidateIngredientNames,
} from "@/data/recipe-review";
import {
  buildReviewResolution,
  loadAllReviewIssues,
  loadReviewIssuesForCandidate,
  reviewResolutionSnapshot,
} from "@/data/review-issue";
import { buildResolutionPreview, recipeServingsBasis } from "@/data/review-preview";
import { resolveCanonicalIngredientId } from "@/data/published-ingredients";
import { knownIngredient } from "@/data/ingredient-catalogue";
import { loadPipelineAdminData } from "@/data/pipeline-admin";
import { hasOwnerAnswers } from "@/data/own-recipes";
import {
  loadResumeStatus,
  loadSubRecipeLinkPreview,
  loadUnresolvedWeightPositions,
} from "@/data/recipe-readiness";
import { getRecipeOverrideRepository } from "@/lib/supabase/recipe-override";
import { getRecipeReviewRepository } from "@/lib/supabase/recipe-review";
import { getReviewResolutionRepository } from "@/lib/supabase/review-resolution";
import { recordReviewAuditEvent } from "@/lib/supabase/review-resolution-audit";

import { loadIngredientsById, loadRecipeViewer } from "@/lib/recipe-data";
import { loadActiveBorrowExpansion } from "@/lib/supabase/ingredient-data-borrow";
import { loadDrainedShare, loadPackageWeight } from "./gap-fill-price";
import { lookupGramPerBreadSlice, lookupMassFacts } from "./mass-facts";
import { recipeRunHistory, requestPipelineRun, rerunsInProgress } from "./pipeline-run";

/**
 * Oppskriftsproblemer for agentkøen (ADR 0181, trinn C), på samme data og regler som admin-flaten:
 * problemene leses fra fil-køen, beslutningene ligger i `review_resolutions`, forhåndsvisningen er den
 * samme deterministiske som admin ser, og en ny kjøring bes om på samme måte som admins knapp.
 */

/**
 * Alle lagrede beslutninger som gjelder (tom uten lager). Et ingrediensvalg som ble tatt for en annen linje
 * enn den problemet nå peker på, er utdatert og teller ikke (#713). Kaster ved lagringsfeil.
 */
export async function loadResolutions(): Promise<ReviewResolution[]> {
  const stored = (await getReviewResolutionRepository()?.list()) ?? [];
  const issues = new Map(loadAllReviewIssues().map((issue) => [issue.id, issue]));
  return stored.filter((resolution) => {
    const issue = issues.get(resolution.issueId);
    return issue === undefined || resolutionAppliesToIssue(resolution, issue);
  });
}

/** Så mange ganger prøves en tilbakeholdt oppskrift igjen på en uke bare fordi dataene er på plass. */
const MAX_DATA_RUNS = 2;

/** Kan problemet avgjøres nå? Samme regel som når løsningen tas i bruk (`apply-review-issues`). */
function acceptsDecision(issue: ReviewIssue): boolean {
  return (
    issue.candidateId !== undefined &&
    acceptsReviewDecision(candidateById(issue.candidateId)?.status, issue)
  );
}

/** Problemer uten beslutning som kan avgjøres nå. Kaster ved lagringsfeil. */
export async function pendingIssues(resolutions?: ReviewResolution[]): Promise<ReviewIssue[]> {
  if (!getReviewResolutionRepository()) return [];
  return pendingReviewIssues(
    loadAllReviewIssues(),
    resolutions ?? (await loadResolutions()),
  ).filter(acceptsDecision);
}

/**
 * Porsjonen vurderes etter de andre problemene i oppskriften. Mengdene avgjør hva en porsjon gir, og de lagrede beslutningene
 * regnes med (`withDecisions`), så alt går i én ny kjøring.
 */
const readyForAgents = (pending: readonly ReviewIssue[]): ReviewIssue[] =>
  pending.filter(
    (issue) =>
      issue.kind !== "unreviewed_portions" ||
      !pending.some(
        (other) =>
          other.candidateId === issue.candidateId &&
          other.id !== issue.id &&
          holdsPublication(other),
      ),
  );

/** Åpne problemer: uten beslutning, og uten en pågående kjøring for oppskriften. */
async function openIssues(): Promise<ReviewIssue[]> {
  const [issues, running] = await Promise.all([pendingIssues(), rerunsInProgress()]);
  return readyForAgents(issues).filter((issue) => !running.has(issue.candidateId ?? ""));
}

/** Beslutningene som er lagret for kandidatens problemer, men ennå ikke tatt i bruk av en ny kjøring. */
function candidateResolutions(
  candidateId: string,
  resolutions: readonly ReviewResolution[],
): ReviewResolution[] {
  const issueIds = new Set(loadReviewIssuesForCandidate(candidateId).map((issue) => issue.id));
  return resolutions.filter((resolution) => issueIds.has(resolution.issueId));
}

/**
 * Hva i oppskriften et problem (og dermed løsningen på det) berører: antall porsjoner, én ingredienslinje,
 * eller stegene og utstyret. Løsninger på ulike linjer påvirker ikke hverandre; å fjerne en linje flytter derimot
 * posisjonene til alle linjene etter den. Et avvik fra kilden kan rettes både på linjen og i stegene (#881).
 */
function issueScopes(issue: ReviewIssue | undefined): string[] {
  if (issue?.kind === "missing_servings" || issue?.kind === "unreviewed_portions")
    return ["servings"];
  const line =
    issue?.subjectType === "recipe_line" && issue.linePosition !== undefined
      ? `line:${issue.linePosition}`
      : undefined;
  if (line === undefined) return ["steps"];
  return issue?.kind === "source_deviation" ? [line, "steps"] : [line];
}

function conflicts(
  stored: ReviewResolution,
  storedIssue: ReviewIssue | undefined,
  scopes: readonly string[],
): boolean {
  const storedScopes = issueScopes(storedIssue);
  if (storedScopes.some((scope) => scopes.includes(scope))) return true;
  const onLine = (scope: string) => scope.startsWith("line:");
  return stored.action === "remove" && storedScopes.some(onLine) && scopes.some(onLine);
}

/**
 * Deterministisk fingeravtrykk av grunnlaget et forslag ble vurdert mot: kandidatens oppskrift og de
 * lagrede beslutningene for kandidaten som berører det samme (samme linje, eller stegene/utstyret).
 * Endres en av dem før kontrollen godkjenner (en ny kjøring, eller en løsning lagret på det samme imens),
 * er forhåndsvisningen utdatert. Løsninger på andre linjer gjør den ikke utdatert.
 */
function baselineFingerprint(
  recipe: Recipe,
  issue: ReviewIssue,
  resolutions: readonly ReviewResolution[],
): string {
  const candidateId = issue.candidateId ?? "";
  const issuesById = new Map(
    loadReviewIssuesForCandidate(candidateId).map((item) => [item.id, item] as const),
  );
  const scopes = issueScopes(issue);
  const stored = candidateResolutions(candidateId, resolutions)
    .filter(
      (resolution) =>
        issue.kind === "unreviewed_portions" ||
        conflicts(resolution, issuesById.get(resolution.issueId), scopes),
    )
    .map((resolution) => resolution.id)
    .sort();
  return createHash("sha256")
    .update(JSON.stringify(recipe))
    .update("|")
    .update(stored.join(","))
    .digest("hex");
}

function view(
  issue: ReviewIssue,
  recipe: Recipe | undefined,
  names: CandidateIngredientNames,
): RecipeIssueView {
  const lineName =
    issue.linePosition !== undefined ? names.byLinePosition.get(issue.linePosition) : undefined;
  const idName = issue.ingredientId ? names.byIngredientId.get(issue.ingredientId) : undefined;
  return {
    issueId: issue.id,
    candidateId: issue.candidateId ?? "",
    recipeTitle: recipe?.title ?? null,
    kind: issue.kind,
    severity: issue.severity,
    explanation: issue.explanation,
    agentSuggestion: issue.agentSuggestion ?? null,
    subject: {
      linePosition: issue.linePosition ?? null,
      ingredientName: lineName ?? idName ?? null,
      stepOrder: issue.stepOrder ?? null,
      equipmentName: issue.equipmentName ?? null,
    },
    context: issue.context ?? null,
  };
}

export function describeRecipe(recipe: Recipe, names: CandidateIngredientNames): RecipeIssueRecipe {
  return {
    title: recipe.title,
    servings: recipe.servings,
    ...(recipe.servingsNotInSource ? { servingsNotInSource: true as const } : {}),
    ...(recipe.servingsEstimateApproved ? { servingsEstimateApproved: true as const } : {}),
    ...(recipe.servingsRange ? { servingsRange: recipe.servingsRange } : {}),
    source: { title: recipe.source.title, url: recipe.source.url ?? null },
    ingredients: recipe.ingredients.map((line, position) => ({
      position,
      ingredientId: line.ingredientId,
      name: names.byLinePosition.get(position) ?? line.ingredientId,
      displayQuantity: line.displayQuantity ?? null,
      displayUnit: line.displayUnit ?? null,
      countedUnit: line.countedUnit ?? null,
      ...(line.canonicalUnit === "g" && line.canonicalQuantity !== undefined
        ? { canonicalGrams: line.canonicalQuantity * (line.edibleWeight?.fraction ?? 1) }
        : {}),
      ...(lineIsMeasuredCooked(line) ? { measuredCooked: true as const } : {}),
      note: line.note ?? null,
      optional: line.optional,
      unspecifiedQuantity: line.unspecifiedQuantity === true,
      ...(line.unspecifiedAccepted ? { unspecifiedAccepted: true as const } : {}),
      ...(line.coating ? { coating: line.coating.role } : {}),
      section: line.section ?? null,
      ...(line.gramPerServing ? { gramPerServing: line.gramPerServing } : {}),
      ...(line.sourceLines ? { sourceLines: line.sourceLines } : {}),
      ...(line.weightWithLiquid ? { weightWithLiquid: true as const } : {}),
      ...(line.cookingWater ? { cookingWater: line.cookingWater.use } : {}),
    })),
    equipment: recipe.equipment,
    preparationSteps: recipe.preparationSteps,
    cookingSteps: recipe.cookingSteps,
    steps: recipe.steps,
    ...(recipe.removedIngredientIds ? { removedIngredientIds: recipe.removedIngredientIds } : {}),
  };
}

async function portionBasis(recipe: Recipe): Promise<RecipePortionBasis> {
  const [viewer, ingredientsById] = await Promise.all([loadRecipeViewer(), loadIngredientsById()]);
  const view = viewer(recipe);
  const grams = view.ingredientContributions.reduce(
    (sum, { eatenGrams = 0 }) => sum + eatenGrams,
    0,
  );
  return {
    source: knownSourceServings(recipe),
    categories: recipe.categories ?? null,
    kcalPerServing: view.energyPerServingKcal,
    rawGramsPerServing: grams > 0 ? Math.round(grams / recipe.servings) : null,
    problems: recipePortionProblems(recipe, view, ingredientsById),
    current: recipe.portions?.review ? recipe.portions : null,
  };
}

/** Hvorfor en vurdering av porsjonen ikke følger regelen, eller `null`. Regnes ut med tallene nettstedet viser. */
async function portionDecisionIssue(
  { action, structuredPayload }: ProposedRecipeResolution,
  recipe: Recipe,
): Promise<string | null> {
  if (action !== "set_portions") return null;
  const decision = PortionDecision.safeParse(structuredPayload);
  if (!decision.success) return "Vurderingen av porsjonene er ikke gyldig.";
  const [viewer, ingredientsById] = await Promise.all([loadRecipeViewer(), loadIngredientsById()]);
  const after = withPortionDecision(recipe, decision.data);
  return portionDecisionProblem(after, portionFactsOf(after, viewer(after), ingredientsById));
}

/** Oppskriften slik den blir når de lagrede beslutningene er tatt i bruk. */
function withDecisions(
  recipe: Recipe,
  candidateId: string,
  resolutions: readonly ReviewResolution[],
): Recipe {
  const issues = loadReviewIssuesForCandidate(candidateId).filter(
    ({ status }) => status === "open",
  );
  const byId = new Map(issues.map((issue) => [issue.id, issue]));
  const decided = resolutions.filter((resolution) => {
    const issue = byId.get(resolution.issueId);
    return issue !== undefined && resolutionAppliesToIssue(resolution, issue);
  });
  // `updatedAt` holdes fast, så fingeravtrykket av oppskriften er det samme til noe er endret.
  return planReviewResolutions(recipe, issues, decided, recipe.updatedAt).recipe;
}

async function findOpen(issueId: string) {
  const resolutions = await loadResolutions();
  const issue = readyForAgents(await pendingIssues(resolutions)).find(
    (candidate) => candidate.id === issueId,
  );
  if (!issue?.candidateId) return null;
  if ((await rerunsInProgress()).has(issue.candidateId)) return RUNNING;
  const fileRecipe = loadCandidateRecipe(issue.candidateId);
  if (!fileRecipe) return null;
  const recipe =
    issue.kind === "unreviewed_portions"
      ? withDecisions(fileRecipe, issue.candidateId, resolutions)
      : fileRecipe;
  return {
    issue,
    candidateId: issue.candidateId,
    recipe,
    names: loadCandidateIngredientNames(issue.candidateId),
    resolutions,
    fingerprint: baselineFingerprint(recipe, issue, resolutions),
  };
}

/**
 * Ingrediensen i `choose_match` og `add_ingredient` løses mot korpuset, så linjen aldri får en ukjent id.
 * Linjens egen ingrediens kan alltid velges: da bekreftes koblingen (#713). Valget bindes til linjen.
 * Andelen i `set_edible_weight` leses på nytt fra Matvaretabellen, og bindes til linjen på samme måte (#868).
 * Er den hentet fra en butikkvare (#910), gjelder andelen koden leste da løsningen ble foreslått.
 */
function normalize(
  proposal: ProposedRecipeResolution,
  { recipe, issue }: { recipe: Recipe; issue: ReviewIssue },
): ProposedRecipeResolution | null {
  if (proposal.action === "add_ingredient") {
    const id = proposal.structuredPayload?.ingredientId;
    const ingredientId =
      typeof id === "string" ? resolveCanonicalIngredientId(id.trim()) : undefined;
    return ingredientId
      ? { ...proposal, structuredPayload: { ...proposal.structuredPayload, ingredientId } }
      : null;
  }
  const line =
    issue.linePosition === undefined ? undefined : recipe.ingredients[issue.linePosition];
  if (proposal.action === "set_edible_weight") {
    const { foodId, productEan, fraction, cookingWater } = proposal.structuredPayload ?? {};
    const water = DecidedCookingWater.safeParse(cookingWater);
    if (water.success)
      return line?.cookingWater
        ? { ...proposal, structuredPayload: cookingWaterPayload(water.data, line) }
        : null;
    const weight = LineEdibleWeight.safeParse(
      typeof productEan === "string"
        ? { fraction, productEan }
        : typeof foodId === "string"
          ? { fraction: ediblePartFor(foodId)?.fraction, foodId }
          : { fraction: 1 },
    );
    return line && weight.success
      ? { ...proposal, structuredPayload: edibleWeightPayload(weight.data, line) }
      : null;
  }
  if (proposal.action === "set_coating") {
    // Rollene bindes til linjene slik de er nå (#869).
    const roles = CoatingAssignment.array().safeParse(proposal.structuredPayload?.assignments);
    const assignments = roles.success ? bindCoatingRoles(recipe.ingredients, roles.data) : null;
    return assignments ? { ...proposal, structuredPayload: { assignments } } : null;
  }
  if (proposal.action === "correct_from_source") {
    // Kildens ord kommer alltid fra det registrerte problemet, aldri fra forslaget.
    const sourceText = issue.context?.sourceText;
    const correction = SourceCorrection.safeParse(proposal.structuredPayload);
    return typeof sourceText === "string" && correction.success
      ? {
          ...proposal,
          structuredPayload: sourceCorrectionPayload(correction.data, sourceText, line),
        }
      : null;
  }
  if (proposal.action !== "choose_match") {
    return line
      ? { ...proposal, structuredPayload: bindPayloadToLine(proposal.structuredPayload, line) }
      : proposal;
  }
  const raw = proposal.structuredPayload?.matchedIngredientId;
  if (typeof raw !== "string" || !line) return null;
  const chosen = raw.trim();
  const matchedIngredientId =
    chosen === line.ingredientId ? chosen : resolveCanonicalIngredientId(chosen);
  const variety = proposal.structuredPayload?.variety;
  return matchedIngredientId
    ? {
        ...proposal,
        structuredPayload: matchChoicePayload(
          matchedIngredientId,
          line,
          typeof variety === "string" ? variety : undefined,
        ),
      }
    : null;
}

/**
 * Hva linjen får av `link_subrecipe` (#758), eller hvorfor den ikke kan kobles. Sjekkes både ved
 * forslaget og når løsningen lagres. `null` for alle andre handlinger.
 */
async function subRecipeLink(
  proposal: ProposedRecipeResolution,
  { recipe, issue }: { recipe: Recipe; issue: ReviewIssue },
) {
  if (proposal.action !== "link_subrecipe") return null;
  const id = proposal.structuredPayload?.subRecipeId;
  return typeof id === "string" && issue.linePosition !== undefined
    ? loadSubRecipeLinkPreview(recipe, issue.linePosition, id)
    : { problem: "Problemet gjelder ikke en linje som kan kobles til en oppskrift." };
}

function build(proposal: ProposedRecipeResolution, extra: { reviewedBy?: string; notes?: string }) {
  const now = new Date().toISOString();
  return buildReviewResolution(
    {
      issueId: proposal.issueId,
      action: proposal.action,
      ...(proposal.freeText ? { freeText: proposal.freeText } : {}),
      ...(proposal.structuredPayload ? { structuredPayload: proposal.structuredPayload } : {}),
      ...extra,
    },
    { id: randomUUID(), now },
  );
}

/** Bekrefter ingrediensvalget bare den ingrediensen linjen alt har (#713)? Da blir ikke linjen endret. */
function confirmsOwnIngredient(
  resolution: ReviewResolution | undefined,
  issue: ReviewIssue,
): boolean {
  return (
    resolution?.action === "choose_match" &&
    issue.ingredientId !== undefined &&
    resolution.structuredPayload?.matchedIngredientId === issue.ingredientId
  );
}

const NOT_OPEN = {
  ok: false as const,
  code: "not_open" as const,
  message: "Problemet er ikke åpent lenger (avgjort, eller oppskriften er kjørt på nytt).",
};

/** Markør fra `findOpen`: oppskriften har en pågående kjøring. */
const RUNNING = "running" as const;
const RERUN_IN_PROGRESS = {
  ok: false as const,
  code: "rerun_in_progress" as const,
  message:
    "Oppskriften er sendt til en ny kjøring som ikke er ferdig ennå. Ingenting lagres før kjøringen er tatt i bruk: problemet legges i kø igjen etterpå hvis det fortsatt finnes.",
};

/**
 * Beslutninger om hele oppskriften (redaktør eller agentkontroll, ADR 0187) som ikke er tatt i bruk ennå:
 * oppskriften står fortsatt til vurdering, eller er holdt tilbake og forkastet.
 */
function unusedDecisions(decisions: readonly RecipeReviewDecision[]): RecipeReviewDecision[] {
  const { candidates } = loadPipelineAdminData();
  return currentRecipeReviewDecisions(decisions, candidates).filter((decision) => {
    const status = candidateById(decision.candidateId)?.status;
    return (
      status === "needs_review" ||
      (status === "blocked_on_ingredients" && decision.decision === "rejected")
    );
  });
}

/** Hvilke oppskrifter en ny kjøring kan gjøre noe med, og hvilke som fortsatt mangler data. */
async function rerunOverview(): ReturnType<RecipeIssuePort["rerunOverview"]> {
  const [resolutions, running, decisions, history] = await Promise.all([
    loadResolutions(),
    rerunsInProgress(),
    getRecipeReviewRepository()?.list() ?? [],
    recipeRunHistory(),
  ]);
  const decided = new Map(resolutions.map((item) => [item.issueId, item.updatedAt]));
  /** Når det siste som en ny kjøring kan ta i bruk, ble lagret. */
  const newestInput = new Map<string, number>();
  const noteInput = (candidateId: string, savedAt: string) =>
    newestInput.set(candidateId, Math.max(newestInput.get(candidateId) ?? 0, Date.parse(savedAt)));
  const byCandidate = new Map<string, number>();
  for (const issue of loadAllReviewIssues()) {
    const decidedAt = decided.get(issue.id);
    if (!issue.candidateId || issue.status !== "open" || !decidedAt) continue;
    if (!acceptsDecision(issue)) continue;
    noteInput(issue.candidateId, decidedAt);
    byCandidate.set(issue.candidateId, (byCandidate.get(issue.candidateId) ?? 0) + 1);
  }
  const { candidates } = loadPipelineAdminData();
  const statusById = new Map(candidates.map((candidate) => [candidate.id, candidate.status]));
  const decisionByCandidate = new Map(
    unusedDecisions(decisions).map((decision) => {
      noteInput(decision.candidateId, decision.updatedAt);
      return [decision.candidateId, decision.decision] as const;
    }),
  );
  // Tilbakeholdte oppskrifter der agentene har fylt det som manglet.
  const resume = await loadResumeStatus(
    [...statusById]
      .filter(
        ([candidateId, status]) =>
          status === "blocked_on_ingredients" &&
          !decisionByCandidate.has(candidateId) &&
          !running.has(candidateId),
      )
      .map(([candidateId]) => candidateId),
  );
  const dataComplete = new Set([...resume].filter(([, { ready }]) => ready).map(([id]) => id));
  const candidateIds = new Set([
    ...byCandidate.keys(),
    ...decisionByCandidate.keys(),
    ...dataComplete,
  ]);
  /**
   * Oppskriften er alt kjørt med det den venter på, og venter fortsatt. Datahull har ikke noe tidspunkt:
   * der gjelder det når filene er uendret, eller når to kjøringer ikke har hjulpet.
   */
  const lastTried = (candidateId: string): string | null => {
    const last = history.get(candidateId);
    if (!last) return null;
    const input = newestInput.get(candidateId);
    if (input !== undefined) {
      return input <= Date.parse(last.lastRequestedAt) ? last.lastRequestedAt : null;
    }
    return last.unchanged || last.count >= MAX_DATA_RUNS ? last.lastRequestedAt : null;
  };
  const awaiting = [...candidateIds]
    .filter((candidateId) => !running.has(candidateId))
    .map((candidateId) => {
      const decision = decisionByCandidate.get(candidateId);
      const tried = lastTried(candidateId);
      const recipe = loadCandidateRecipe(candidateId);
      return {
        candidateId,
        recipeTitle: recipe?.title ?? null,
        ingredientIds: [...new Set(recipe?.ingredients.map((line) => line.ingredientId))],
        resolutions: byCandidate.get(candidateId) ?? 0,
        ...(decision ? { decision } : {}),
        ...(dataComplete.has(candidateId) ? { dataComplete: true as const } : {}),
        ...(tried ? { triedAt: tried } : {}),
      };
    });
  const heldBack = [...resume].flatMap(([candidateId, { ready, missing }]) => {
    if (ready) return [];
    const names = loadCandidateIngredientNames(candidateId).byIngredientId;
    return [
      {
        candidateId,
        recipeTitle: loadCandidateRecipe(candidateId)?.title ?? null,
        missing: missing.map((item) => ({
          ...item,
          name: names.get(item.ingredientId) ?? item.ingredientId,
        })),
      },
    ];
  });
  return { awaiting, heldBack };
}

/**
 * Hvorfor kilden ikke kan hentes på nytt. En redaktørs endring erstatter hele ingredienslista, så den ville
 * lagt den gamle lista over den nye oppskriften. En beslutning som ikke er tatt i bruk, ville sluttet å gjelde:
 * en godkjent oppskrift ville forsvunnet fra nettstedet, og en forkastet ville kommet tilbake.
 */
function refetchProblem(
  candidate: ReturnType<typeof candidateById>,
  editedRecipeIds: ReadonlySet<string>,
  decidedIds: ReadonlySet<string>,
): string | null {
  if (!candidate) return "ukjent oppskrift.";
  if (!crawlableRecipePage(candidate.sourceUrl) && !hasOwnerAnswers(candidate.id)) {
    return "kilden kan ikke hentes automatisk, og det ligger ingen svar fra eieren i data/pipeline/own-recipes/.";
  }
  if (!canRefetchCandidate(candidate.status)) return `oppskriften har status ${candidate.status}.`;
  if (candidate.recipeId && editedRecipeIds.has(candidate.recipeId)) {
    return "en redaktør har endret ingrediensene. Endringen må fjernes først.";
  }
  if (decidedIds.has(candidate.id)) {
    return "en beslutning om oppskriften er ikke tatt i bruk ennå. Bestill en vanlig kjøring først.";
  }
  return null;
}

/** Hvorfor oppskriften ikke kan skåres på nytt etter en koderettelse, eller `null` når den kan det. */
function codeFixProblem(
  candidate: ReturnType<typeof candidateById>,
  editedRecipeIds: ReadonlySet<string>,
): string | null {
  if (!candidate) return "ukjent oppskrift.";
  if (!canRescoreCandidate(candidate.status)) return `oppskriften har status ${candidate.status}.`;
  // Kjøringen skårer filversjonen. Leseren får redaktørens versjon, så skårene i fila ville ikke stemt uansett.
  if (
    candidate.status === "published" &&
    candidate.recipeId &&
    editedRecipeIds.has(candidate.recipeId)
  ) {
    return "en redaktør har endret oppskriften, og nettstedet bruker den versjonen.";
  }
  return null;
}

/** Oppskriftene en redaktør har endret. */
async function editedRecipeIds(): Promise<Set<string>> {
  const overrides = (await getRecipeOverrideRepository()?.list()) ?? [];
  return new Set(overrides.map((override) => override.recipeId));
}

export function createWebRecipeIssuePort(): RecipeIssuePort {
  return {
    async listOpenIssues() {
      const issues = await openIssues();
      const byCandidate = new Map<
        string,
        { recipe: Recipe | undefined; names: CandidateIngredientNames }
      >();
      return issues.map((issue) => {
        const candidateId = issue.candidateId ?? "";
        let context = byCandidate.get(candidateId);
        if (!context) {
          context = {
            recipe: loadCandidateRecipe(candidateId),
            names: loadCandidateIngredientNames(candidateId),
          };
          byCandidate.set(candidateId, context);
        }
        return view(issue, context.recipe, context.names);
      });
    },

    async getIssue(issueId) {
      const found = await findOpen(issueId);
      if (found === RUNNING) return { rerunInProgress: true };
      if (!found) return null;
      return {
        issue: view(found.issue, found.recipe, found.names),
        recipe: {
          ...describeRecipe(found.recipe, found.names),
          ...(found.issue.kind === "missing_servings"
            ? { servingsBasis: recipeServingsBasis(found.recipe, await loadRecipeViewer()) }
            : {}),
          ...(found.issue.kind === "unreviewed_portions"
            ? { portionBasis: await portionBasis(found.recipe) }
            : {}),
        },
      };
    },

    async preview(proposal) {
      const found = await findOpen(proposal.issueId);
      if (found === RUNNING) return RERUN_IN_PROGRESS;
      if (!found) return NOT_OPEN;
      const normalized = normalize(proposal, found);
      if (!normalized) {
        return {
          ok: false,
          code: "invalid",
          message: "Fant ikke ingrediensen eller matvaren du valgte. Bruk id-en fra søket.",
        };
      }
      // To fulle steglister på samme oppskrift ville overskrevet hverandre: vent til den lagrede er
      // tatt i bruk av en ny kjøring.
      if (
        rewritesSteps(normalized) &&
        candidateResolutions(found.candidateId, found.resolutions).some(
          (resolution) =>
            rewritesSteps(resolution) &&
            loadReviewIssuesForCandidate(found.candidateId).some(
              (issue) => issue.id === resolution.issueId && issue.status === "open",
            ),
        )
      ) {
        return {
          ok: false,
          code: "awaiting_rerun",
          message:
            "Stegene i denne oppskriften er alt rettet, og rettelsen er ikke tatt i bruk ennå. Gi fra deg oppgaven med release_task (not_attempted) og prøv igjen etter neste kjøring.",
        };
      }
      const link = await subRecipeLink(normalized, found);
      if (link && "problem" in link) return { ok: false, code: "invalid", message: link.problem };
      const portionProblem = await portionDecisionIssue(normalized, found.recipe);
      if (portionProblem !== null) return { ok: false, code: "invalid", message: portionProblem };
      const viewer = await loadRecipeViewer();
      try {
        const preview = buildResolutionPreview({
          recipe: found.recipe,
          issue: found.issue,
          resolution: build(normalized, {}),
          now: new Date().toISOString(),
          viewer,
        });
        if (!preview.applied) {
          return {
            ok: false,
            code: "not_applied",
            message: `Løsningen ville ikke endret oppskriften: ${preview.reason ?? "ukjent grunn"}.`,
          };
        }
        return {
          ok: true,
          preview: { ...preview, ...(link ? { subRecipe: link } : {}) },
          fingerprint: found.fingerprint,
        };
      } catch {
        return {
          ok: false,
          code: "invalid",
          message: "Handlingen er ikke gyldig for dette problemet.",
        };
      }
    },

    async record(proposal) {
      const repo = getReviewResolutionRepository();
      if (!repo) return { ok: false, code: "invalid", message: "Databasen er ikke tilgjengelig." };
      const found = await findOpen(proposal.issueId);
      if (found === RUNNING) return RERUN_IN_PROGRESS;
      if (!found) return NOT_OPEN;
      if (found.fingerprint !== proposal.fingerprint) {
        return {
          ok: false,
          code: "stale_proposal",
          message:
            "Oppskriften eller de lagrede løsningene for den er endret siden forslaget ble laget, så forhåndsvisningen gjelder ikke lenger.",
        };
      }
      const normalized = normalize(proposal, found);
      if (!normalized)
        return {
          ok: false,
          code: "invalid",
          message: "Fant ikke den valgte ingrediensen eller matvaren.",
        };
      const link = await subRecipeLink(normalized, found);
      if (link && "problem" in link) return { ok: false, code: "invalid", message: link.problem };
      const portionProblem = await portionDecisionIssue(normalized, found.recipe);
      if (portionProblem !== null) return { ok: false, code: "invalid", message: portionProblem };
      let resolution;
      try {
        resolution = build(normalized, { reviewedBy: proposal.reviewedBy, notes: proposal.notes });
      } catch {
        return {
          ok: false,
          code: "invalid",
          message: "Handlingen er ikke gyldig for dette problemet.",
        };
      }
      // Bare når problemet er uten beslutning: en redaktør kan ha avgjort det imens. En utdatert
      // beslutning (tatt for en annen linje) erstattes; den gamle står fortsatt i revisjonsloggen.
      const outdated = (await repo.list()).find(
        (item) => item.issueId === found.issue.id && !resolutionAppliesToIssue(item, found.issue),
      );
      const saved = outdated
        ? await repo.replaceOutdated(outdated.id, resolution)
        : await repo.insertIfAbsent(resolution);
      if (!saved) {
        return {
          ok: false,
          code: "already_resolved",
          message: "Problemet ble avgjort av noen andre mens kontrollen pågikk.",
        };
      }
      await recordReviewAuditEvent(
        {
          ...reviewResolutionSnapshot(resolution, found.candidateId),
          reviewedBy: proposal.reviewedBy,
        },
        "applied",
      );
      return { ok: true };
    },

    async sourceIngredientLines(candidateId) {
      return loadCandidateSourceIngredientLines(candidateId) ?? null;
    },

    async sourceSteps(candidateId) {
      return loadCandidateSourceSteps(candidateId) ?? null;
    },

    async portionMassFacts(line) {
      // Samme deterministiske oppslag som pipelinen bruker for masse (Matvaretabellen, ellers FAO).
      // Mangler ingrediensen egen tetthet, brukes et godkjent datalån (ADR 0130/0131), som i visningen.
      const facts = lookupMassFacts(line.ingredientId, line.name);
      const expansion = await loadActiveBorrowExpansion();
      const { borrowedDensityByIngredientId, servingPortionByIngredientId } = expansion;
      const borrowed =
        facts?.densityGramPerMl === undefined
          ? borrowedDensityByIngredientId.get(line.ingredientId)
          : undefined;
      const servingPortion = servingPortionByIngredientId.get(line.ingredientId);
      const cookedForm = knownIngredient(line.ingredientId)?.cookedForm;
      const own = {
        id: line.ingredientId,
        canonicalName: line.name,
        ...(facts?.gramPerPiece !== undefined ? { gramPerPiece: facts.gramPerPiece } : {}),
        ...(facts?.gramPerPieceBySize ? { gramPerPieceBySize: facts.gramPerPieceBySize } : {}),
        ...(facts?.gramPerCountedUnit ? { gramPerCountedUnit: facts.gramPerCountedUnit } : {}),
        ...(cookedForm ? { cookedForm } : {}),
      };
      // Ingrediensens egne vekter går foran dem fra en lagret rad, som i skåringen (#922, #1136).
      const {
        gramPerPiece,
        gramPerPieceBySize,
        gramPerCountedUnit,
        cookedForm: cooked,
      } = withStoredAndReserveWeights<typeof own & SnapshotPieceWeights>(
        own,
        expansion.snapshotPieceWeightsByIngredientId.get(line.ingredientId),
      );
      const pieceStandIn = expansion.weightStandInFor(own, "gramPerPiece");
      const sliceStandIn = expansion.weightStandInFor(own, "gramPerCountedUnit.skive");
      // Et volum målt ferdig kokt har vekten til den kokte varen.
      const cookedDensity = line.measuredCooked ? cooked?.densityGramPerMl : undefined;
      const densityGramPerMl = cookedDensity ?? facts?.densityGramPerMl ?? borrowed?.value;
      // Variantene er veid tørre, så de gjelder ikke et mål av den kokte varen.
      const variantWeights = cookedDensity === undefined ? facts?.variantWeights : undefined;
      const gramPerBreadSlice = lookupGramPerBreadSlice(line.name);
      if (
        gramPerPiece === undefined &&
        !gramPerCountedUnit &&
        densityGramPerMl === undefined &&
        gramPerBreadSlice === undefined &&
        servingPortion === undefined
      ) {
        return null;
      }
      return {
        ...(gramPerPiece !== undefined ? { gramPerPiece } : {}),
        ...(gramPerPieceBySize ? { gramPerPieceBySize } : {}),
        ...(variantWeights ? { variantWeights } : {}),
        ...(gramPerCountedUnit ? { gramPerCountedUnit } : {}),
        ...(pieceStandIn !== undefined ? { pieceStandIn } : {}),
        ...(sliceStandIn !== undefined ? { sliceStandIn } : {}),
        ...(densityGramPerMl !== undefined ? { densityGramPerMl } : {}),
        ...(gramPerBreadSlice !== undefined ? { gramPerBreadSlice } : {}),
        ...(servingPortion ? { servingPortion } : {}),
        sourceFoodName:
          facts?.matchedFoodName ?? (borrowed ? `tetthet lånt fra ${borrowed.fromId}` : line.name),
      };
    },

    async unresolvedWeightPositions(candidateId) {
      return loadUnresolvedWeightPositions(candidateId);
    },

    packageWeight: loadPackageWeight,

    drainedShare: loadDrainedShare,

    async openLineIssues(candidateId) {
      // Åpne linjeproblemer for oppskriften, med en eventuell lagret (ikke innført) beslutning.
      const resolutions = await loadResolutions();
      const decided = new Map(resolutions.map((item) => [item.issueId, item]));
      return loadReviewIssuesForCandidate(candidateId).flatMap((issue) =>
        issue.status === "open" &&
        issue.subjectType === "recipe_line" &&
        issue.linePosition !== undefined
          ? [
              {
                issueId: issue.id,
                linePosition: issue.linePosition,
                kind: issue.kind,
                decidedAction: decided.get(issue.id)?.action ?? null,
                confirmsLine: confirmsOwnIngredient(decided.get(issue.id), issue),
              },
            ]
          : [],
      );
    },

    rerunOverview,
    listAwaitingRerun: async () => (await rerunOverview()).awaiting,

    async listRerunsInProgress() {
      return [...(await rerunsInProgress())].map(([candidateId, requestedAt]) => ({
        candidateId,
        recipeTitle: loadCandidateRecipe(candidateId)?.title ?? null,
        requestedAt,
      }));
    },

    requestRerun: (candidateIds, reason, orders) =>
      requestPipelineRun({ candidateIds, ...orders }, reason, "Agentkøen (request_recipe_reruns)"),

    async checkCodeFix(candidateIds) {
      const edited = await editedRecipeIds();
      return candidateIds.map((candidateId) => ({
        candidateId,
        recipeTitle: loadCandidateRecipe(candidateId)?.title ?? null,
        problem: codeFixProblem(candidateById(candidateId), edited),
      }));
    },

    async checkRefetch(candidateIds) {
      const [edited, decisions] = await Promise.all([
        editedRecipeIds(),
        getRecipeReviewRepository()?.list() ?? [],
      ]);
      const decided = new Set(unusedDecisions(decisions).map((item) => item.candidateId));
      return candidateIds.map((candidateId) => {
        const candidate = candidateById(candidateId);
        return {
          candidateId,
          recipeTitle: loadCandidateRecipe(candidateId)?.title ?? null,
          problem: refetchProblem(candidate, edited, decided),
        };
      });
    },
  };
}
