import { assessIngredientReadiness, describeHeldBack } from "./ingredientReadiness";
import { handleApplyReviews, type ReviewDecisionsPort } from "./applyReviewsCli";
import { loadPipelineDbOverlay, withDbOverlay } from "./dbOverlay";
import { createFilePipelineStores, listCandidates, loadWorkRecipe } from "./fileStores";
import type { CliResult } from "./pipelineCli";
import {
  advanceCandidate,
  AVAILABILITY_STOP,
  recipeBorrowedNutrition,
  unavailableIngredients,
  type PipelineStores,
} from "./steps";

/**
 * Slipper tilbakeholdte oppskrifter videre når ingrediensene har fått det de manglet
 * (blocked_on_ingredients → canonicalized). Agentene fyller datahullene i databasen; uten dette steget
 * måtte noen flytte oppskriften for hånd etterpå.
 *
 *  1. Avgjørelsene om nye ingredienser tas i bruk (`apply-reviews`), så en sammenslått ingrediens måles
 *     på den den ble slått sammen med.
 *  2. Hver tilbakeholdt oppskrift måles på nytt med SAMME regel som bevissteget. Bare de som ville
 *     sluppet gjennom, flyttes. Bevissteget sjekker igjen når oppskriften kjøres videre.
 */

export interface ResumeHeldBackOptions {
  dryRun?: boolean;
  /** Overstyrbare porter (test). */
  stores?: PipelineStores;
  decisions?: ReviewDecisionsPort;
}

export async function handleResumeHeldBack(
  baseDir: string,
  options: ResumeHeldBackOptions = {},
): Promise<CliResult> {
  const reviews = await handleApplyReviews(baseDir, {
    dryRun: options.dryRun,
    decisions: options.decisions,
  });
  if (!reviews.ok) return reviews;

  const candidates = (await listCandidates(baseDir)).filter(
    (candidate) => candidate.status === "blocked_on_ingredients",
  );

  const fileStores = createFilePipelineStores(baseDir);
  const stores =
    options.stores ??
    withDbOverlay(fileStores, await loadPipelineDbOverlay(fileStores.ingredients));

  const resumed: string[] = [];
  const held: string[] = [];
  for (const candidate of candidates) {
    const recipe = await loadWorkRecipe(baseDir, candidate.id);
    if (!recipe) {
      held.push(`  - ${candidate.id}: mangler work/${candidate.id}/recipe.json`);
      continue;
    }
    const unavailable = await unavailableIngredients(candidate, recipe, stores);
    if (unavailable.length > 0) {
      held.push(
        `  - «${recipe.title}» (${candidate.id}): ${AVAILABILITY_STOP} ${unavailable.join(" ")}`,
      );
      continue;
    }
    const nutritionFromBorrow = new Set((await recipeBorrowedNutrition(recipe, stores)).keys());
    const readiness = await assessIngredientReadiness(recipe, stores, { nutritionFromBorrow });
    if (readiness.heldBack) {
      held.push(`  - «${recipe.title}» (${candidate.id}): ${describeHeldBack(readiness)}`);
      continue;
    }
    if (!options.dryRun) await advanceCandidate(candidate, "canonicalized", {}, stores);
    resumed.push(`  - «${recipe.title}» (${candidate.id})`);
  }

  const verb = options.dryRun ? "Ville gått videre" : "Går videre (→ canonicalized)";
  return {
    ok: true,
    message: [
      reviews.message,
      `${verb}: ${resumed.length}`,
      ...resumed,
      `Holdes fortsatt tilbake: ${held.length}`,
      ...held,
    ].join("\n"),
  };
}
