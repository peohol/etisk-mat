import "server-only";
import type { RecipeImportPort } from "@etisk-mat/agent-api";
import { requestPipelineRun } from "./pipeline-run";
import { loadRecipeImportViews } from "./recipe-import-views";

/** Nye oppskrifter fra admin for agentkøen (ADR 0188, trinn E). */
export function createWebRecipeImportPort(): RecipeImportPort {
  return {
    list: loadRecipeImportViews,

    async get(submissionId) {
      return (
        (await loadRecipeImportViews()).find((view) => view.submissionId === submissionId) ?? null
      );
    },

    requestRun: (submissionIds, reason) =>
      requestPipelineRun({ submissionIds }, reason, "Agentkøen (follow_up_import)"),
  };
}
