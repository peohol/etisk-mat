import {
  pendingReviewCandidateIds,
  pendingReviewIngredientIds,
  type ReviewIssue,
  type ReviewResolution,
} from "@etisk-mat/domain";
import { loadPipelineAdminData } from "./pipeline-admin";
import { loadAllReviewIssues, pendingEditorIssues } from "./review-issue";
import { publishedRecipes } from "@/lib/recipe-data";
import { loadIngredientReviewDecisions } from "@/lib/supabase/ingredient-review";
import { loadRecipeReviewDecisions } from "@/lib/supabase/recipe-review";
import { loadReviewResolutions } from "@/lib/supabase/review-resolution";
import { countOpenClarifications } from "@/lib/supabase/clarifications";

/**
 * Samler tallene admin-forsiden trenger for å vise HVA SOM VENTER (handlingsorientert), i klartekst.
 * Kombinerer den fil-baserte pipeline-køen (ADR 0053) med admins beslutninger i Supabase (ADR 0066).
 * Robust: degraderer til `available: false` / nuller når køen/Supabase mangler.
 */

/** Pipeline-statuser som regnes som «under arbeid» (verken ferdig, til manuell vurdering eller forkastet). */
const IN_PROGRESS_STATUSES = new Set([
  "fetched",
  "prefiltered",
  "extracted",
  "standardized",
  "parsed",
  "deduped",
  "canonicalized",
  "evidence_gathered",
  "scored",
  "explained",
  "equipped",
  "reviewed",
]);

export interface AdminDashboard {
  /** Fant vi pipeline-køen i det hele tatt? */
  available: boolean;
  /** Ingrediens-utkast som venter på admins review (ikke avgjort i Supabase ennå). */
  pendingIngredientReviews: number;
  /** Oppskrifter holdt tilbake av publiseringsgaten som ennå ikke er vurdert av admin. */
  needsReviewRecipes: number;
  /** Ubehandlede innboks-elementer (ikke startet i pipelinen ennå). */
  inboxItems: number;
  /** Åpne review-problemer (ADR 0102) på tvers av oppskriftene, uten en beslutning ennå. */
  openReviewIssues: number;
  /** Faglige spørsmål fra agentene som venter på svar (avklaringskøen, ADR 0182). */
  openQuestions: number;
  /** Publiserte oppskrifter (vises i appen). */
  publishedRecipes: number;
  /** Kandidater under arbeid i pipelinen. */
  inProgressCandidates: number;
  /** Forkastede kandidater (arkivert). */
  rejectedCandidates: number;
}

export async function loadAdminDashboard(): Promise<AdminDashboard> {
  const pipeline = loadPipelineAdminData();
  // «Publiserte oppskrifter» telles LIVE fra DB (ADR 0142) – inkl. oppskrifter admin har godkjent i
  // appen (ADR 0082) – så tallet speiler det brukeren faktisk ser. Degraderer til bundlet uten Supabase.
  const liveRecipes = await publishedRecipes();
  const decisions = await loadIngredientReviewDecisions();
  const recipeDecisions = await loadRecipeReviewDecisions();

  const pendingIngredientReviews = pendingReviewIngredientIds(
    pipeline.ingredientDrafts.map((draft) => draft.id),
    decisions,
  ).length;

  const counts = countCandidateStatuses(pipeline.candidates.map((candidate) => candidate.status));

  // Trekk fra oppskrifter admin allerede har vurdert (Supabase), så «trenger oppmerksomhet» tømmes.
  const needsReviewCandidateIds = pipeline.candidates
    .filter((candidate) => candidate.status === "needs_review")
    .map((candidate) => candidate.id);
  const pendingNeedsReviewRecipes = pendingReviewCandidateIds(
    needsReviewCandidateIds,
    recipeDecisions,
  ).length;

  // Åpne review-problemer = fil-issues uten en resolusjon i Supabase (ADR 0102/0103). KUN på kandidater
  // som faktisk er til vurdering (`needs_review`): en `published` kandidat kan ha igjen warning-issues
  // (de blokkerer ikke publisering), men /admin/pipeline lenker bare needs_review-kandidatene til
  // detaljsiden der issuene løses – å telle de andre ville gitt et tall uten en vei til å fjerne dem
  // (Codex P2). Degraderer til 0 uten Supabase/katalog.
  // Åpne review-problemer (ADR 0102/0103), på alle IKKE-forkastede kandidater: pipeline-lista lenker nå
  // hver slik kandidat med åpne problemer til detaljsiden der de løses (også `published` med gjenværende
  // warning-issues), så tallet har alltid en vei videre. Forkastede er arkivert og utelates.
  const nonRejectedCandidateIds = pipeline.candidates
    .filter((candidate) => candidate.status !== "rejected")
    .map((candidate) => candidate.id);
  const reviewResolutions = await loadReviewResolutions();
  const openReviewIssues = countOpenReviewIssuesForCandidates(
    loadAllReviewIssues(),
    reviewResolutions,
    nonRejectedCandidateIds,
  );

  return {
    available: pipeline.available,
    pendingIngredientReviews,
    needsReviewRecipes: pendingNeedsReviewRecipes,
    inboxItems: pipeline.inbox.length,
    openReviewIssues,
    openQuestions: await countOpenClarifications(),
    publishedRecipes: liveRecipes.length,
    inProgressCandidates: counts.inProgress,
    rejectedCandidates: counts.rejected,
  };
}

/**
 * Teller åpne review-problemer, men KUN på kandidatene i `candidateIds` (de admin faktisk kan åpne og
 * løse – jf. needs_review). Issues uten `candidateId`, eller på andre kandidater, telles ikke: de ville
 * gitt et tall uten en vei til å fjerne dem. «Åpne» = uten en resolusjon, og ikke et datahull systemet løser selv (`pendingEditorIssues`). Ren funksjon.
 */
export function countOpenReviewIssuesForCandidates(
  issues: readonly ReviewIssue[],
  resolutions: readonly ReviewResolution[],
  candidateIds: readonly string[],
): number {
  const allow = new Set(candidateIds);
  const scoped = issues.filter(
    (issue) => issue.candidateId !== undefined && allow.has(issue.candidateId),
  );
  return pendingEditorIssues(scoped, resolutions).length;
}

/** Teller kandidat-statuser i grupper (til vurdering / under arbeid / forkastet) – ren funksjon. */
export function countCandidateStatuses(statuses: readonly string[]): {
  needsReview: number;
  inProgress: number;
  rejected: number;
} {
  let needsReview = 0;
  let inProgress = 0;
  let rejected = 0;
  for (const status of statuses) {
    if (status === "needs_review") needsReview += 1;
    else if (status === "rejected") rejected += 1;
    else if (IN_PROGRESS_STATUSES.has(status)) inProgress += 1;
  }
  return { needsReview, inProgress, rejected };
}
