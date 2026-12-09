import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createSupabaseAgentApiPorts,
  createSupabaseNotApplicablePort,
  type AgentApiPorts,
} from "@etisk-mat/agent-api";
import { createWebGapPort } from "./gap-port";
import { createWebPricePort } from "./gap-fill-price";

/**
 * Agent-API-ets porter slik web-appen leverer dem: Supabase-portene + hull-porten (ADR 0177),
 * «ikke aktuelt»-merkingene (ADR 0178) og prisporten (ADR 0179).
 */
export function createWebAgentApiPorts(client: SupabaseClient): AgentApiPorts {
  return {
    ...createSupabaseAgentApiPorts(client),
    gaps: createWebGapPort(),
    prices: createWebPricePort(),
    notApplicable: createSupabaseNotApplicablePort(client),
  };
}
