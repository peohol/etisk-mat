import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAgentApiPorts, type AgentApiPorts } from "@etisk-mat/agent-api";
import { createWebGapPort } from "./gap-port";
import { createWebPricePort } from "./gap-fill-price";

/** Agent-API-ets porter slik web-appen leverer dem: Supabase-portene + hull- og prisporten (ADR 0177). */
export function createWebAgentApiPorts(client: SupabaseClient): AgentApiPorts {
  return {
    ...createSupabaseAgentApiPorts(client),
    gaps: createWebGapPort(),
    prices: createWebPricePort(),
  };
}
