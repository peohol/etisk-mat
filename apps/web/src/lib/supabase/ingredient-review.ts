import type { IngredientReviewDecision } from "@etisk-mat/domain";
import { SupabaseIngredientReviewDecisionRepository } from "@etisk-mat/repository";
import { createSupabaseAdminClient } from "./admin";

/**
 * Server-only tilkobling til beslutningene om nye ingredienser (ADR 0062/0180). Agentkøen skriver dem
 * etter uavhengig kontroll; katalogen og fil-køen leser dem.
 *
 * `ingredient_review_decisions` har RLS uten policyer, så oppslaget går via service_role-klienten, aldri
 * fra nettleseren. Returnerer `null` når Supabase ikke er konfigurert (lokal/CI uten miljøvariabler).
 */
export function getIngredientReviewRepository(): SupabaseIngredientReviewDecisionRepository | null {
  const client = createSupabaseAdminClient();
  return client ? SupabaseIngredientReviewDecisionRepository.fromSupabaseClient(client) : null;
}

/** Alle review-beslutninger. `null` når de ikke kan leses (fail closed). */
export async function loadIngredientReviewDecisionsStrict(): Promise<
  IngredientReviewDecision[] | null
> {
  const repo = getIngredientReviewRepository();
  if (!repo) return null;
  try {
    return await repo.list();
  } catch {
    return null;
  }
}

/** Som over, men tom liste når Supabase mangler eller oppslaget feiler – kaster aldri. */
export async function loadIngredientReviewDecisions(): Promise<IngredientReviewDecision[]> {
  return (await loadIngredientReviewDecisionsStrict()) ?? [];
}
