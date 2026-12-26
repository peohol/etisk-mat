import "server-only";
import { createHash, randomUUID } from "node:crypto";
import {
  acceptsReviewDecision,
  pendingReviewIssues,
  type Recipe,
  type ReviewIssue,
  type ReviewResolution,
} from "@etisk-mat/domain";
import type {
  ProposedRecipeResolution,
  RecipeIssuePort,
  RecipeIssueRecipe,
  RecipeIssueView,
} from "@etisk-mat/agent-api";
import {
  candidateById,
  loadCandidateIngredientNames,
  loadCandidateRecipe,
  loadCandidateSourceIngredientLines,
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
import { loadPipelineAdminData } from "@/data/pipeline-admin";
import { candidatesReadyToResume, loadUnresolvedWeightPositions } from "@/data/recipe-readiness";
import { triggerPipelineRun } from "@/lib/pipeline-trigger";
import { SUBMISSION_LOCK_PREFIX } from "./recipe-import-port";
import { getRecipeRerunRequestStore } from "@/lib/supabase/recipe-rerun-requests";
import { getRecipeReviewRepository } from "@/lib/supabase/recipe-review";
import { getReviewResolutionRepository } from "@/lib/supabase/review-resolution";
import { recordReviewAuditEvent } from "@/lib/supabase/review-resolution-audit";

import { loadActiveBorrowExpansion } from "@/lib/supabase/ingredient-data-borrow";
import { lookupMassFacts } from "./mass-facts";

/**
 * Oppskriftsproblemer for agentkøen (ADR 0181, trinn C), på samme data og regler som admin-flaten:
 * problemene leses fra fil-køen, beslutningene ligger i `review_resolutions`, forhåndsvisningen er den
 * samme deterministiske som admin ser, og en ny kjøring bes om på samme måte som admins knapp.
 */

/** Alle lagrede beslutninger (tom uten lager). Kaster ved lagringsfeil. */
async function loadResolutions(): Promise<ReviewResolution[]> {
  return (await getReviewResolutionRepository()?.list()) ?? [];
}

/** Hvor lenge en forespurt kjøring låser oppskriften hvis filene ikke endres (kjøringen feilet). */
const RERUN_LOCK_HOURS = 12;

/** Eldste tidspunkt en forespurt kjøring fortsatt låser fra. */
function rerunLockSince(): string {
  return new Date(Date.now() - RERUN_LOCK_HOURS * 3_600_000).toISOString();
}

/**
 * Fingeravtrykk av oppskriftens filer i fil-køen: kandidatens status, oppskriften og problemlista.
 * Statusen er med fordi en kjøring kan ta i bruk en beslutning uten å røre oppskrift eller problemer
 * (forkasting endrer bare kandidatens status) – ellers ville låsen stått i 12 timer etter merget PR.
 */
export function candidateBaseline(candidateId: string): string {
  return createHash("sha256")
    .update(JSON.stringify(candidateById(candidateId)?.status ?? null))
    .update("|")
    .update(JSON.stringify(loadCandidateRecipe(candidateId) ?? null))
    .update("|")
    .update(JSON.stringify(loadReviewIssuesForCandidate(candidateId)))
    .digest("hex");
}

/**
 * Oppskrifter med en pågående kjøring (ADR 0181): en ny kjøring er bedt om, og oppskriftens filer er
 * uendret siden (kjørings-PR-en er ikke merget). Kjøringen lager problemlista på nytt, så en løsning
 * lagret imens ville verken blitt tatt med eller fanget opp etterpå. Kart fra kandidat til tidspunkt.
 * Kaster ved lagringsfeil.
 */
export async function rerunsInProgress(): Promise<Map<string, string>> {
  const store = getRecipeRerunRequestStore();
  if (!store) return new Map();
  const running = new Map<string, string>();
  // Bare den nyeste forespørselen per oppskrift teller (listen er nyeste først): en eldre rad skal ikke
  // låse igjen hvis filene skulle gå tilbake til et tidligere fingeravtrykk.
  const seen = new Set<string>();
  for (const request of await store.listSince(rerunLockSince())) {
    // Låser for innsendinger (trinn E, ADR 0188) deler tabellen, men gjelder ingen oppskrift.
    if (request.candidateId.startsWith(SUBMISSION_LOCK_PREFIX)) continue;
    if (seen.has(request.candidateId)) continue;
    seen.add(request.candidateId);
    if (request.baseline === candidateBaseline(request.candidateId)) {
      running.set(request.candidateId, request.requestedAt);
    }
  }
  return running;
}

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

/** Åpne problemer: uten beslutning, og uten en pågående kjøring for oppskriften. */
async function openIssues(): Promise<ReviewIssue[]> {
  const [issues, running] = await Promise.all([pendingIssues(), rerunsInProgress()]);
  return issues.filter((issue) => !running.has(issue.candidateId ?? ""));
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
 * posisjonene til alle linjene etter den.
 */
function issueScope(issue: ReviewIssue | undefined): string {
  if (issue?.kind === "missing_servings") return "servings";
  return issue?.subjectType === "recipe_line" && issue.linePosition !== undefined
    ? `line:${issue.linePosition}`
    : "steps";
}

function conflicts(
  stored: ReviewResolution,
  storedIssue: ReviewIssue | undefined,
  scope: string,
): boolean {
  const storedScope = issueScope(storedIssue);
  if (storedScope === scope) return true;
  return storedScope.startsWith("line:") && scope.startsWith("line:") && stored.action === "remove";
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
  const scope = issueScope(issue);
  const stored = candidateResolutions(candidateId, resolutions)
    .filter((resolution) => conflicts(resolution, issuesById.get(resolution.issueId), scope))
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
    source: { title: recipe.source.title, url: recipe.source.url ?? null },
    ingredients: recipe.ingredients.map((line, position) => ({
      position,
      ingredientId: line.ingredientId,
      name: names.byLinePosition.get(position) ?? line.ingredientId,
      displayQuantity: line.displayQuantity ?? null,
      displayUnit: line.displayUnit ?? null,
      countedUnit: line.countedUnit ?? null,
      note: line.note ?? null,
      optional: line.optional,
      unspecifiedQuantity: line.unspecifiedQuantity === true,
      section: line.section ?? null,
      ...(line.sourceLines ? { sourceLines: line.sourceLines } : {}),
    })),
    equipment: recipe.equipment,
    preparationSteps: recipe.preparationSteps,
    cookingSteps: recipe.cookingSteps,
    steps: recipe.steps,
  };
}

async function findOpen(issueId: string) {
  const resolutions = await loadResolutions();
  const issue = (await pendingIssues(resolutions)).find((candidate) => candidate.id === issueId);
  if (!issue?.candidateId) return null;
  if ((await rerunsInProgress()).has(issue.candidateId)) return RUNNING;
  const recipe = loadCandidateRecipe(issue.candidateId);
  if (!recipe) return null;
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
 * Samme tolkning som admin-skjemaet: et valgt ingrediensnavn i `choose_match` løses mot korpuset, så
 * linjen aldri nøkles om til en ukjent id.
 */
function normalize(proposal: ProposedRecipeResolution): ProposedRecipeResolution | null {
  if (proposal.action !== "choose_match") return proposal;
  const raw = proposal.structuredPayload?.matchedIngredientId;
  const matchedIngredientId =
    typeof raw === "string" ? resolveCanonicalIngredientId(raw.trim()) : undefined;
  return matchedIngredientId ? { ...proposal, structuredPayload: { matchedIngredientId } } : null;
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
            ? { servingsBasis: recipeServingsBasis(found.recipe) }
            : {}),
        },
      };
    },

    async preview(proposal) {
      const found = await findOpen(proposal.issueId);
      if (found === RUNNING) return RERUN_IN_PROGRESS;
      if (!found) return NOT_OPEN;
      const normalized = normalize(proposal);
      if (!normalized) {
        return {
          ok: false,
          code: "invalid",
          message: "Fant ikke ingrediensen du valgte. Bruk id-en fra search.",
        };
      }
      // To fulle steglister på samme oppskrift ville overskrevet hverandre: vent til den lagrede er
      // tatt i bruk av en ny kjøring.
      if (
        normalized.action === "edit_steps" &&
        candidateResolutions(found.candidateId, found.resolutions).some(
          (resolution) => resolution.action === "edit_steps",
        )
      ) {
        return {
          ok: false,
          code: "awaiting_rerun",
          message:
            "Stegene i denne oppskriften er alt rettet, og rettelsen er ikke tatt i bruk ennå. Gi fra deg oppgaven med release_task (not_attempted) og prøv igjen etter neste kjøring.",
        };
      }
      try {
        const preview = buildResolutionPreview({
          recipe: found.recipe,
          issue: found.issue,
          resolution: build(normalized, {}),
          now: new Date().toISOString(),
        });
        if (!preview.applied) {
          return {
            ok: false,
            code: "not_applied",
            message: `Løsningen ville ikke endret oppskriften: ${preview.reason ?? "ukjent grunn"}.`,
          };
        }
        return { ok: true, preview: { ...preview }, fingerprint: found.fingerprint };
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
      const normalized = normalize(proposal);
      if (!normalized)
        return { ok: false, code: "invalid", message: "Fant ikke den valgte ingrediensen." };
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
      // Bare når problemet er uten beslutning: en redaktør kan ha avgjort det imens.
      if (!(await repo.insertIfAbsent(resolution))) {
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

    async portionMassFacts(line) {
      // Samme deterministiske oppslag som pipelinen bruker for masse (Matvaretabellen, ellers FAO).
      // Mangler ingrediensen egen tetthet, brukes et godkjent datalån (ADR 0130/0131), som i visningen.
      const facts = lookupMassFacts(line.ingredientId, line.name);
      const borrowed =
        facts?.densityGramPerMl === undefined
          ? (await loadActiveBorrowExpansion()).borrowedDensityByIngredientId.get(line.ingredientId)
          : undefined;
      const gramPerPiece = facts?.gramPerPiece;
      const gramPerCountedUnit = facts?.gramPerCountedUnit;
      const densityGramPerMl = facts?.densityGramPerMl ?? borrowed?.value;
      if (gramPerPiece === undefined && !gramPerCountedUnit && densityGramPerMl === undefined) {
        return null;
      }
      return {
        ...(gramPerPiece !== undefined ? { gramPerPiece } : {}),
        ...(gramPerCountedUnit ? { gramPerCountedUnit } : {}),
        ...(densityGramPerMl !== undefined ? { densityGramPerMl } : {}),
        sourceFoodName:
          facts?.matchedFoodName ?? `tetthet lånt fra ${borrowed?.fromId ?? "ukjent"}`,
      };
    },

    async unresolvedWeightPositions(candidateId) {
      return loadUnresolvedWeightPositions(candidateId);
    },

    async openLineIssues(candidateId) {
      // Åpne linjeproblemer for oppskriften, med en eventuell lagret (ikke innført) beslutning.
      const resolutions = await loadResolutions();
      const decided = new Map(resolutions.map((item) => [item.issueId, item.action]));
      return loadReviewIssuesForCandidate(candidateId).flatMap((issue) =>
        issue.status === "open" &&
        issue.subjectType === "recipe_line" &&
        issue.linePosition !== undefined
          ? [
              {
                issueId: issue.id,
                linePosition: issue.linePosition,
                kind: issue.kind,
                decidedAction: decided.get(issue.id) ?? null,
              },
            ]
          : [],
      );
    },

    async listAwaitingRerun() {
      const [resolutions, running, decisions] = await Promise.all([
        loadResolutions(),
        rerunsInProgress(),
        getRecipeReviewRepository()?.list() ?? [],
      ]);
      const decided = new Set(resolutions.map((item) => item.issueId));
      const byCandidate = new Map<string, number>();
      for (const issue of loadAllReviewIssues()) {
        if (!issue.candidateId || issue.status !== "open" || !decided.has(issue.id)) continue;
        if (!acceptsDecision(issue)) continue;
        byCandidate.set(issue.candidateId, (byCandidate.get(issue.candidateId) ?? 0) + 1);
      }
      // Beslutninger om hele oppskriften (redaktør eller agentkontroll, ADR 0187) som ikke er tatt i
      // bruk ennå: oppskriften står fortsatt til vurdering, eller er holdt tilbake og forkastet.
      const statusById = new Map(
        loadPipelineAdminData().candidates.map((candidate) => [candidate.id, candidate.status]),
      );
      const decisionByCandidate = new Map(
        decisions
          .filter((decision) => {
            const status = statusById.get(decision.candidateId);
            return (
              status === "needs_review" ||
              (status === "blocked_on_ingredients" && decision.decision === "rejected")
            );
          })
          .map((decision) => [decision.candidateId, decision.decision] as const),
      );
      // Tilbakeholdte oppskrifter der agentene har fylt det som manglet.
      const dataComplete = new Set(
        await candidatesReadyToResume(
          [...statusById]
            .filter(
              ([candidateId, status]) =>
                status === "blocked_on_ingredients" &&
                !decisionByCandidate.has(candidateId) &&
                !running.has(candidateId),
            )
            .map(([candidateId]) => candidateId),
        ),
      );
      const candidateIds = new Set([
        ...byCandidate.keys(),
        ...decisionByCandidate.keys(),
        ...dataComplete,
      ]);
      return [...candidateIds]
        .filter((candidateId) => !running.has(candidateId))
        .map((candidateId) => {
          const decision = decisionByCandidate.get(candidateId);
          return {
            candidateId,
            recipeTitle: loadCandidateRecipe(candidateId)?.title ?? null,
            resolutions: byCandidate.get(candidateId) ?? 0,
            ...(decision ? { decision } : {}),
            ...(dataComplete.has(candidateId) ? { dataComplete: true as const } : {}),
          };
        });
    },

    async listRerunsInProgress() {
      return [...(await rerunsInProgress())].map(([candidateId, requestedAt]) => ({
        candidateId,
        recipeTitle: loadCandidateRecipe(candidateId)?.title ?? null,
        requestedAt,
      }));
    },

    async requestRerun(candidateIds, reason) {
      const store = getRecipeRerunRequestStore();
      // Fingeravtrykket tas FØR kjøringen bes om: det er filene slik kjøringen finner dem. Låsen tas
      // atomisk før kjøringen sendes, så en samtidig forespørsel for de samme filene ikke får den.
      const baselines = candidateIds.map((candidateId) => ({
        candidateId,
        baseline: candidateBaseline(candidateId),
      }));
      const claimed = store
        ? await store.claim(baselines, "Agentkøen (request_recipe_reruns)", rerunLockSince())
        : baselines.map(({ candidateId }) => ({ id: "", candidateId }));
      const claimedIds = new Set(claimed.map((row) => row.candidateId));
      const toRun = candidateIds.filter((candidateId) => claimedIds.has(candidateId));
      const alreadyRunning = candidateIds.filter((candidateId) => !claimedIds.has(candidateId));
      if (toRun.length === 0) return { outcome: "already_running", alreadyRunning };

      const labels = toRun.map((candidateId) => {
        const title = loadCandidateRecipe(candidateId)?.title;
        return title ? `«${title}» (${candidateId})` : candidateId;
      });
      const result = await triggerPipelineRun(
        `${reason} Kjør «pnpm pipeline apply-review-issues», så «pnpm pipeline apply-recipe-reviews» (beslutninger om hele oppskrifter) og «pnpm pipeline resume-held-back» (tilbakeholdte oppskrifter), og deretter pipelinen for ${labels.join(", ")} – alt i ÉN kjøring og ÉN PR. Finnes det alt en åpen kjørings-PR, oppdater den i stedet for å lage en ny.`,
      );
      if (result.outcome !== "sent" && store) {
        // Ingen kjøring ble sendt: slipp egne låser, ellers ville oppskriftene vært låst i 12 timer.
        try {
          await store.release(claimed.map((row) => row.id));
        } catch (error) {
          console.warn(
            `[recipe-issues] kjøringslåsen ble ikke sluppet: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
      return alreadyRunning.length > 0 ? { ...result, alreadyRunning } : result;
    },
  };
}
