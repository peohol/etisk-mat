import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createSupabaseAgentApiPorts,
  createSupabaseNotApplicablePort,
  type AgentApiPorts,
} from "@etisk-mat/agent-api";
import { createWebGapPort } from "./gap-port";
import { createWebPricePort } from "./gap-fill-price";
import { createWebRecipeIssuePort } from "./recipe-issue-port";

/**
 * Agent-API-ets porter slik web-appen leverer dem: Supabase-portene + hull-porten (ADR 0177),
 * «ikke aktuelt»-merkingene (ADR 0178), prisporten (ADR 0179) og oppskriftsproblemene (ADR 0181).
 */
export function createWebAgentApiPorts(client: SupabaseClient): AgentApiPorts {
  return {
    ...createSupabaseAgentApiPorts(client),
    gaps: createWebGapPort(),
    prices: createWebPricePort(),
    notApplicable: createSupabaseNotApplicablePort(client),
    recipeIssues: createWebRecipeIssuePort(),
  };
}
