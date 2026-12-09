import "server-only";
import type { AgentTask } from "@etisk-mat/domain";
import { fromAgentTaskRow } from "@etisk-mat/agent-api";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/** Hvor mange av de nyeste oppgavene redaktørens innsyn ser på. */
const RECENT_TASK_LIMIT = 500;

/**
 * De nyeste «fyll hull»- og kontrolloppgavene i agentkøen, til redaktørens innsyn på /admin/gaps
 * (ADR 0177). Bare lesing. Tom liste når Supabase mangler eller kallet feiler – kaster aldri, så
 * admin-siden alltid laster.
 */
export async function loadRecentAgentFillTasks(): Promise<AgentTask[]> {
  const client = createSupabaseAdminClient();
  if (!client) return [];
  try {
    const { data, error } = await client
      .from("agent_tasks")
      .select("*")
      .in("kind", ["fill_gap", "quality_check"])
      .eq("subject_type", "ingredient")
      .order("updated_at", { ascending: false })
      .limit(RECENT_TASK_LIMIT);
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map(fromAgentTaskRow);
  } catch {
    return [];
  }
}
