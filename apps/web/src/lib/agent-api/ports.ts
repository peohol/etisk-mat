import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createSupabaseAgentApiPorts,
  createSupabaseNewIngredientPort,
  createSupabaseNotApplicablePort,
  createSupabaseRecipeMenuFactsPort,
  type AgentApiPorts,
} from "@etisk-mat/agent-api";
import { loadImageSubjects } from "@/data/image-subjects";
import { ingredientIdentity } from "@/data/ingredient-id-bridge";
import {
  loadPipelineReference,
  replacedRecipeSlugs,
  withRecipeFileData,
} from "@/data/pipeline-reference";
import { entityImageKey, listEntityImages } from "@/lib/supabase/entity-image";
import { createImageCandidateStore } from "@/lib/supabase/image-candidate";
import { createWebBorrowedWeightPort } from "./borrowed-weight";
import { createWebGapPort } from "./gap-port";
import { createImageReceiver } from "./chatgpt-image-transfer";
import { createImagePort } from "./image-port";
import { createWebPipelineRunPort } from "./pipeline-run";
import { createWebPricePort } from "./gap-fill-price";
import { syncNewIngredients } from "./new-ingredient-sync";
import { createWebRecipeDecisionPort } from "./recipe-decision-port";
import { createWebRecipeImportPort } from "./recipe-import-port";
import { createWebRecipeIssuePort } from "./recipe-issue-port";

/**
 * Agent-API-ets porter slik web-appen leverer dem: Supabase-portene + hull-porten (ADR 0177),
 * «ikke aktuelt»-merkingene (ADR 0178), prisporten (ADR 0179) oppskriftsproblemene (ADR 0181) og
 * agentkontrollen av oppskrifter til vurdering (ADR 0187) og nye oppskrifter fra admin (ADR 0188),
 * kjøringene av fil-pipelinen og bildeforslagene fra ChatGPT (#812).
 */
export function createWebAgentApiPorts(client: SupabaseClient): AgentApiPorts {
  const supabasePorts = createSupabaseAgentApiPorts(client, ingredientIdentity);
  return {
    ...supabasePorts,
    content: {
      ...supabasePorts.content,
      // En oppskrift som er tatt ut av bruk, er ikke lenger i katalogen for agentene heller.
      listRecipes: async () => {
        const recipes = withRecipeFileData(await supabasePorts.content.listRecipes());
        const published = recipes.filter(({ status }) => status === "published");
        const replaced = new Set(replacedRecipeSlugs(published));
        return recipes.filter(
          ({ id, externalId, slug }) =>
            !loadPipelineReference().withdrawnRecipes.has(externalId ?? id) && !replaced.has(slug),
        );
      },
    },
    newIngredients: {
      ...createSupabaseNewIngredientPort(client),
      syncFromPipeline: () => syncNewIngredients(client),
    },
    gaps: createWebGapPort(),
    prices: createWebPricePort(),
    borrowedWeights: createWebBorrowedWeightPort(),
    notApplicable: createSupabaseNotApplicablePort(client),
    recipeIssues: createWebRecipeIssuePort(),
    recipeMenuFacts: createSupabaseRecipeMenuFactsPort(client),
    recipeDecisions: createWebRecipeDecisionPort(),
    recipeImports: createWebRecipeImportPort(),
    pipelineRuns: createWebPipelineRunPort(),
    images: createImagePort({
      loadSubjects: loadImageSubjects,
      loadImageKeys: async () =>
        new Set(
          (await listEntityImages()).map((image) =>
            entityImageKey(image.entityType, image.entityId),
          ),
        ),
      candidates: createImageCandidateStore(client),
      receive: createImageReceiver(),
    }),
  };
}
