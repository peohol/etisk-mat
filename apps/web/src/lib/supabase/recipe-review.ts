import type { RecipeReviewDecision } from "@etisk-mat/domain";
import { SupabaseRecipeReviewDecisionRepository } from "@etisk-mat/repository";
import { createSupabaseAdminClient } from "./admin";

/**
 * Server-only tilkobling til admins oppskrifts-review-beslutninger (ADR 0082).
 *
 * Admin-køen er uautentisert (foreløpig), og `recipe_review_decisions` har RLS uten policyer
 * (server-only). Skrivingen går derfor via service_role-klienten (createSupabaseAdminClient), som
 * omgår RLS – aldri fra nettleseren. Returnerer `null` når Supabase ikke er konfigurert (lokal/CI
 * uten miljøvariabler), slik at admin-siden degraderer pent i stedet for å krasje.
 */
export function getRecipeReviewRepository(): SupabaseRecipeReviewDecisionRepository | null {
  const client = createSupabaseAdminClient();
  return client ? SupabaseRecipeReviewDecisionRepository.fromSupabaseClient(client) : null;
}

/** Alle review-beslutninger (tom liste hvis Supabase ikke er konfigurert eller oppslaget feiler). */
export async function loadRecipeReviewDecisions(): Promise<RecipeReviewDecision[]> {
  const repo = getRecipeReviewRepository();
  if (!repo) return [];
  try {
    return await repo.list();
  } catch {
    return [];
  }
}
