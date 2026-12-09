import "server-only";
import { pendingReviewCandidateIds } from "@etisk-mat/domain";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { computeCoveredDimensionKeys, computeIngredientGaps } from "@/data/ingredient-gaps";
import { splitReviewQueue } from "@/data/ingredient-review";
import { loadPipelineAdminData } from "@/data/pipeline-admin";
import { loadAllReviewIssues, openIssueCountByCandidate } from "@/data/review-issue";
import {
  buildGapFillReviewItems,
  buildNutritionGapPointers,
  gapKey,
  loadAgentGapFillEntries,
} from "@/data/agent-gap-fill-suggestions";
import {
  appliedSuggestionKey,
  loadAgentSubstitutionEntries,
  resolveAgentSuggestions,
  type DisplayRecipeLines,
} from "@/data/agent-substitution-suggestions";
import { nameByIngredientId } from "@/data/recipe-edit-facts";
import { eligibleWelfareIngredientIds } from "@/data/welfare-source-eligibility";
import { loadIngredientReviewDecisions } from "@/lib/supabase/ingredient-review";
import { loadIngredientGapHints } from "@/lib/supabase/ingredient-gap-hint";
import { loadActiveAdminEvidenceByIngredientId } from "@/lib/supabase/ingredient-admin-evidence";
import { loadIngredientWelfareSources } from "@/lib/supabase/ingredient-welfare-source";
import { loadIngredientDataBorrows } from "@/lib/supabase/ingredient-data-borrow";
import { loadSubstitutionsForRecipe } from "@/lib/supabase/ingredient-substitution";
import { loadRecipeReviewDecisions } from "@/lib/supabase/recipe-review";
import { loadReviewResolutions } from "@/lib/supabase/review-resolution";
import { countOpenClarifications } from "@/lib/supabase/clarifications";
import { publishedRecipeViews } from "@/lib/recipe-data";

/*
 * Antall ventende admin-oppgaver per seksjon (ADR 0152) – grunnlaget for tallindikatorene i
 * admin-menyen og «Admin»-punktet i hovedmenyen. Teller KUN ting admin må ta stilling til:
 *
 *  - Ingrediens-review: nye ingredienser som venter på godkjenn/slå sammen/avvis.
 *  - Mangler og forslag: oppskrifter som venter på vurdering (eller har åpne spørsmål),
 *    ett-klikks-forslag, byttealternativ-forslag, og datamangler ingen har håndtert ennå.
 *    Mangler som alt er «sendt til systemet» teller IKKE (admin venter bare).
 *
 * Overlapp telles én gang: et forslag for en manglende dimensjon og selve mangelen er samme oppgave
 * (samme ingrediens + område).
 */

export interface AdminTaskCounts {
  /** Nye ingredienser som venter på review. */
  ingredientReview: number;
  /** Handlingskrevende punkter på «Mangler og forslag». */
  gaps: number;
  /** Faglige spørsmål fra agentene som venter på svar (avklaringskøen, ADR 0183). */
  questions: number;
  total: number;
}

const mapRecipeId = createFixtureIdToUuidMapper();

export async function loadAdminTaskCounts(): Promise<AdminTaskCounts> {
  const [
    ingredientDecisions,
    recipeDecisions,
    reviewResolutions,
    hints,
    adminEvidence,
    welfareSources,
    borrows,
    gapsRows,
    coveredKeys,
    views,
  ] = await Promise.all([
    loadIngredientReviewDecisions(),
    loadRecipeReviewDecisions(),
    loadReviewResolutions(),
    loadIngredientGapHints(),
    loadActiveAdminEvidenceByIngredientId(),
    loadIngredientWelfareSources(),
    loadIngredientDataBorrows(),
    computeIngredientGaps(),
    computeCoveredDimensionKeys(),
    publishedRecipeViews(),
  ]);
  const questions = await countOpenClarifications();

  const pipeline = loadPipelineAdminData();

  // 1) Ingrediens-review: utkast uten beslutning.
  const { pending } = splitReviewQueue(pipeline.ingredientDrafts, ingredientDecisions);
  const ingredientReview = pending.length;

  // 2a) Oppskrifter som venter: needs_review uten beslutning, eller med åpne spørsmål.
  const pendingCandidates = new Set(
    pendingReviewCandidateIds(
      pipeline.candidates
        .filter((candidate) => candidate.status === "needs_review")
        .map((candidate) => candidate.id),
      recipeDecisions,
    ),
  );
  const openIssues = openIssueCountByCandidate(loadAllReviewIssues(), reviewResolutions);
  const candidateCount = pipeline.candidates.filter(
    (candidate) =>
      candidate.status !== "rejected" &&
      (pendingCandidates.has(candidate.id) || (openIssues.get(candidate.id) ?? 0) > 0),
  ).length;

  // 2b) Handlingskrevende (ingrediens, område)-par: mangler som ikke er sendt til systemet, pluss
  // forslag (ett-klikks + nærings-pekere). Union, så samme hull ikke telles to ganger.
  const approvedKeys = new Set<string>();
  for (const [ingredientId, evidence] of adminEvidence) {
    for (const item of evidence) {
      if (item.dimension) approvedKeys.add(gapKey(ingredientId, item.dimension));
    }
  }
  for (const source of welfareSources) approvedKeys.add(gapKey(source.ingredientId, "welfare"));
  for (const borrow of borrows) {
    if (borrow.nutritionFromId) approvedKeys.add(gapKey(borrow.ingredientId, "nutrition"));
  }
  const dismissedKeys = new Set<string>();
  const submittedKeys = new Set<string>();
  for (const hint of hints) {
    const key = gapKey(hint.ingredientId, hint.dimension);
    if (hint.status === "dismissed") dismissedKeys.add(key);
    if (hint.status === "submitted") submittedKeys.add(key);
  }
  const entries = loadAgentGapFillEntries();
  const actionablePairs = new Set<string>();
  // `coveredKeys` (ADR 0176): luk bort forslag for data som ALLEREDE finnes live, så indikatoren ikke
  // teller et «mangler …» admin ikke har (samme autoritative dekningssignal som selve «Mangler»-siden).
  for (const item of buildGapFillReviewItems(
    entries,
    approvedKeys,
    dismissedKeys,
    eligibleWelfareIngredientIds(),
    coveredKeys,
  )) {
    actionablePairs.add(gapKey(item.ingredientId, item.dimension));
  }
  for (const pointer of buildNutritionGapPointers(
    entries,
    approvedKeys,
    dismissedKeys,
    coveredKeys,
  )) {
    actionablePairs.add(gapKey(pointer.ingredientId, "nutrition"));
  }
  for (const row of gapsRows) {
    for (const dimension of row.missing) {
      const key = gapKey(row.ingredientId, dimension);
      if (!dismissedKeys.has(key) && !submittedKeys.has(key)) actionablePairs.add(key);
    }
  }

  // 2c) Byttealternativ-forslag som kan godkjennes.
  const suggestionEntries = loadAgentSubstitutionEntries();
  let suggestionCount = 0;
  if (suggestionEntries.length > 0) {
    const suggestionRecipeIds = new Set(suggestionEntries.map((entry) => entry.recipeId));
    const appliedKeys = new Set<string>();
    for (const view of views) {
      if (!suggestionRecipeIds.has(view.id)) continue;
      try {
        const stored = await loadSubstitutionsForRecipe(mapRecipeId(view.id));
        for (const sub of stored) {
          if (sub.provenanceRunId !== undefined) {
            appliedKeys.add(
              appliedSuggestionKey(view.id, sub.recipeIngredientPosition, sub.provenanceRunId),
            );
          }
        }
      } catch {
        // Uten DB teller vi forslaget som ventende – ærlig nok for en indikator.
      }
    }
    const displayRecipesById = new Map<string, DisplayRecipeLines>(
      views.map((view) => [view.id, { lineNames: view.ingredients.map((line) => line.name) }]),
    );
    suggestionCount = resolveAgentSuggestions(
      suggestionEntries,
      displayRecipesById,
      new Map(nameByIngredientId),
      appliedKeys,
    ).filter((suggestion) => suggestion.valid && !suggestion.alreadyApplied).length;
  }

  const gaps = candidateCount + actionablePairs.size + suggestionCount;
  return { ingredientReview, gaps, questions, total: ingredientReview + gaps + questions };
}
