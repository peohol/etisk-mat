import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createSupabaseAgentApiPorts,
  createSupabaseNewIngredientPort,
  createSupabaseNotApplicablePort,
  type AgentApiPorts,
} from "@etisk-mat/agent-api";
import { ingredientIdentity } from "@/data/ingredient-id-bridge";
import { createWebBorrowedWeightPort } from "./borrowed-weight";
import { createWebGapPort } from "./gap-port";
import { createChatGptImageTransferPort } from "./chatgpt-image-transfer";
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
 * kjøringene av fil-pipelinen og mottaket av bildefiler fra ChatGPT.
 */
export function createWebAgentApiPorts(client: SupabaseClient): AgentApiPorts {
  return {
    ...createSupabaseAgentApiPorts(client, ingredientIdentity),
    newIngredients: {
      ...createSupabaseNewIngredientPort(client),
      syncFromPipeline: () => syncNewIngredients(client),
    },
    gaps: createWebGapPort(),
    prices: createWebPricePort(),
    borrowedWeights: createWebBorrowedWeightPort(),
    notApplicable: createSupabaseNotApplicablePort(client),
    recipeIssues: createWebRecipeIssuePort(),
    recipeDecisions: createWebRecipeDecisionPort(),
    recipeImports: createWebRecipeImportPort(),
    pipelineRuns: createWebPipelineRunPort(),
    imageTransfer: createChatGptImageTransferPort(),
  };
}
