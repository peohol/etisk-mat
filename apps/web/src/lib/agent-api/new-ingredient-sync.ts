import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PipelineIngredientSync } from "@etisk-mat/agent-api";
import {
  buildPublishedCorpusRepositoriesFromClient,
  evaluateLiveProjectionGuard,
  loadPipelineCorpus,
  syncPipelineIngredients,
} from "@etisk-mat/repository";
import { findPipelineDir } from "@/data/pipeline-admin";

/** Innenfor `maxDuration` (60 s) på agent-rutene, med tid igjen til å legge oppgavene i køen. */
const TIME_BUDGET_MS = 35_000;

/**
 * Nye ingredienser fra siste sammenslåtte kjøring inn i databasen, så de når agentkøen (ADR 0180). Leser
 * fil-køen som følger med utrullingen, og har samme skrivevakt som «Gjør synlig» (ADR 0172).
 */
export async function syncNewIngredients(client: SupabaseClient): Promise<PipelineIngredientSync> {
  const guard = evaluateLiveProjectionGuard({
    SUPABASE_URL: process.env.SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    ALLOW_LIVE_PROJECTION: process.env.ALLOW_LIVE_PROJECTION,
    DISABLE_LIVE_PROJECTION: process.env.DISABLE_LIVE_PROJECTION,
  });
  if (guard.mode !== "write") {
    console.warn(`syncNewIngredients blokkert: ${guard.reasons.join("; ")}`);
    return {
      ok: false,
      message: "Overføring av nye ingredienser til databasen er slått av i dette miljøet.",
    };
  }
  const pipelineDir = findPipelineDir();
  if (!pipelineDir) return { ok: false, message: "Fant ikke fil-køen i denne utrullingen." };
  const deadline = Date.now() + TIME_BUDGET_MS;
  const result = await syncPipelineIngredients(buildPublishedCorpusRepositoriesFromClient(client), {
    raw: loadPipelineCorpus(pipelineDir),
    hasTimeLeft: () => Date.now() < deadline,
  });
  return { ok: true, ...result };
}
