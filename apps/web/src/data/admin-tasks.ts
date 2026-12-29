import "server-only";
import { loadCatalogReadiness } from "@etisk-mat/repository";
import { loadIngredientGapState } from "@/data/ingredient-gaps";
import { selectPublishedNotLive } from "@/data/live-catalog-status";
import { findPipelineDir, loadPipelineAdminData } from "@/data/pipeline-admin";
import { loadNewVersions } from "@/data/new-recipe-versions";
import { loadRecipeDataGapsByCandidate } from "@/data/recipe-readiness";
import { countOpenClarifications } from "@/lib/supabase/clarifications";
import { countPendingImageCandidates } from "@/lib/supabase/image-candidate";
import { publishedRecipeViews } from "@/lib/recipe-data";

/*
 * Antall ventende admin-oppgaver per seksjon (ADR 0152) – grunnlaget for tallindikatorene i
 * admin-menyen og «Admin»-punktet i hovedmenyen. Teller KUN ting admin må ta stilling til, og
 * det samme som sidene viser som oppgaver:
 *
 *  - Oppskrifter og data: publiseringsklare oppskrifter som kan gjøres synlige, og nye versjoner av
 *    oppskrifter som alt er synlige (én oppgave til sammen). Oppskrifter til
 *    vurdering, problemene i dem og datahull teller IKKE: dem løser systemet selv (ADR 0189/0190).
 *    Nye ingredienser avgjøres i agentkøen (ADR 0180).
 *  - Bilder: forslag fra ChatGPT som venter på godkjenning.
 */

export interface AdminTaskCounts {
  /** Handlingskrevende punkter på «Oppskrifter og data». */
  gaps: number;
  /** Faglige spørsmål fra agentene som venter på svar (avklaringskøen, ADR 0182). */
  questions: number;
  /** Bildeforslag fra ChatGPT som venter på godkjenning (#812). */
  images: number;
  total: number;
}

export async function loadAdminTaskCounts(): Promise<AdminTaskCounts> {
  const [gapState, views, questions, images] = await Promise.all([
    loadIngredientGapState(),
    publishedRecipeViews(),
    countOpenClarifications(),
    countPendingImageCandidates(),
  ]);

  const pipeline = loadPipelineAdminData();

  // Publiseringsklare oppskrifter som kan gjøres synlige (alle datahull lukket, ADR 0190).
  const publishedNotLive = selectPublishedNotLive(
    pipeline.candidates,
    loadCatalogReadiness(findPipelineDir()),
    new Set(views.map((view) => view.id)),
  );
  const dataGapsByCandidate = await loadRecipeDataGapsByCandidate(
    publishedNotLive.map((recipe) => recipe.candidateId),
    gapState,
  );
  const readyForCatalog = publishedNotLive.filter(
    (recipe) =>
      recipe.waitingFor.length === 0 &&
      (dataGapsByCandidate.get(recipe.candidateId) ?? []).length === 0,
  ).length;

  // Alle nye versjoner vises med ett klikk, så de er én oppgave.
  const newVersions = (await loadNewVersions(gapState)).length > 0 ? 1 : 0;

  const gaps = readyForCatalog + newVersions;

  return { gaps, questions, images, total: gaps + questions + images };
}
