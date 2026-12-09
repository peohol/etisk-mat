import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createSupabaseAgentApiPorts,
  createSupabaseNotApplicablePort,
  type AgentApiPorts,
} from "@etisk-mat/agent-api";
import { createWebGapPort } from "./gap-port";

/**
 * Agent-API-ets porter slik web-appen leverer dem: Supabase-portene + hull-porten (ADR 0177) og
 * «ikke aktuelt»-merkingene (ADR 0178).
 */
export function createWebAgentApiPorts(client: SupabaseClient): AgentApiPorts {
  return {
    ...createSupabaseAgentApiPorts(client),
    gaps: createWebGapPort(),
    notApplicable: createSupabaseNotApplicablePort(client),
  };
}
