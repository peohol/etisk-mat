import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAgentApiPorts, type AgentApiPorts } from "@etisk-mat/agent-api";
import { createWebGapPort } from "./gap-port";

/** Agent-API-ets porter slik web-appen leverer dem: Supabase-portene + hull-porten (ADR 0177). */
export function createWebAgentApiPorts(client: SupabaseClient): AgentApiPorts {
  return { ...createSupabaseAgentApiPorts(client), gaps: createWebGapPort() };
}
