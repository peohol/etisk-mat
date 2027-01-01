import { currentRecipeReviewDecisions, pendingReviewCandidateIds } from "@etisk-mat/domain";
import { loadPipelineAdminData } from "./pipeline-admin";
import { publishedRecipes } from "@/lib/recipe-data";
import { isRecipeSlugVisible, loadRecipeVisibility } from "@/lib/recipe-visibility";
import { loadRecipeReviewDecisions } from "@/lib/supabase/recipe-review";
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
  /** Oppskrifter holdt tilbake av publiseringsgaten som ennå ikke er vurdert av admin. */
  needsReviewRecipes: number;
  /** Ubehandlede innboks-elementer (ikke startet i pipelinen ennå). */
  inboxItems: number;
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
  const [liveRecipes, visibility] = await Promise.all([publishedRecipes(), loadRecipeVisibility()]);
  const recipeDecisions = currentRecipeReviewDecisions(
    await loadRecipeReviewDecisions(),
    pipeline.candidates,
  );

  const counts = countCandidateStatuses(pipeline.candidates.map((candidate) => candidate.status));

  // Trekk fra oppskrifter admin allerede har vurdert (Supabase), så «trenger oppmerksomhet» tømmes.
  const needsReviewCandidateIds = pipeline.candidates
    .filter((candidate) => candidate.status === "needs_review")
    .map((candidate) => candidate.id);
  const pendingNeedsReviewRecipes = pendingReviewCandidateIds(
    needsReviewCandidateIds,
    recipeDecisions,
  ).length;

  return {
    available: pipeline.available,
    needsReviewRecipes: pendingNeedsReviewRecipes,
    inboxItems: pipeline.inbox.length,
    openQuestions: await countOpenClarifications(),
    publishedRecipes: liveRecipes.filter(({ slug }) => isRecipeSlugVisible(slug, visibility))
      .length,
    inProgressCandidates: counts.inProgress,
    rejectedCandidates: counts.rejected,
  };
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
