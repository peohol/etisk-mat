import "server-only";
import type { IngredientGapDimension } from "@etisk-mat/domain";
import { createSupabaseAgentApiPorts, rejectedFillTask } from "@etisk-mat/agent-api";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createWebGapPort } from "./gap-port";

/** Avsenderen oppgaven merkes med (aldri redaktørens e-post, ADR 0182). */
const CREATED_BY = "Administrator i appen";

/**
 * Legger et hull tilbake i agentkøen etter at redaktøren har fjernet en automatisk verdi, med det
 * forkastede valget og grunnen. Gjør ingenting når hullet ikke er åpent (en eldre pris gjelder igjen)
 * eller agenter ikke kan fylle det. Et nytt trykk er trygt: køen har én aktiv oppgave per hull.
 * Returnerer false når køen ikke kunne nås, eller når en annen aktiv oppgave ikke har grunnen med seg.
 */
export async function requeueRemovedFill(input: {
  ingredientId: string;
  dimension: IngredientGapDimension;
  lookupKey: string | null;
  reason: string;
}): Promise<boolean> {
  const client = createSupabaseAdminClient();
  if (!client) return false;
  try {
    const gap = (await createWebGapPort().listOpenGaps()).find(
      (open) => open.ingredientId === input.ingredientId && open.dimension === input.dimension,
    );
    if (!gap || gap.agentBlockedReason) return true;
    const { created, task } = await createSupabaseAgentApiPorts(client).queue.enqueue(
      rejectedFillTask({
        ingredientId: input.ingredientId,
        dimension: input.dimension,
        payload: { name: gap.name, slug: gap.slug, category: gap.category },
        rejected: { lookupKey: input.lookupKey, reason: input.reason },
        createdBy: CREATED_BY,
      }),
    );
    const rejected = task.payload.rejected as { reason?: unknown } | undefined;
    return created || rejected?.reason === input.reason;
  } catch {
    return false;
  }
}
