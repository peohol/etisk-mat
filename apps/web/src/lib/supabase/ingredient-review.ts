import type { IngredientReviewDecision } from "@etisk-mat/domain";
import { SupabaseIngredientReviewDecisionRepository } from "@etisk-mat/repository";
import { createSupabaseAdminClient } from "./admin";

/**
 * Server-only tilkobling til admins ingrediens-review-beslutninger (ADR 0062/0066).
 *
 * Admin-køen er uautentisert (foreløpig), og `ingredient_review_decisions` har RLS uten policyer
 * (server-only). Skrivingen går derfor via service_role-klienten (createSupabaseAdminClient), som
 * omgår RLS – aldri fra nettleseren. Returnerer `null` når Supabase ikke er konfigurert (lokal/CI
 * uten miljøvariabler), slik at admin-siden degraderer pent i stedet for å krasje.
 */
export function getIngredientReviewRepository(): SupabaseIngredientReviewDecisionRepository | null {
  const client = createSupabaseAdminClient();
  return client ? SupabaseIngredientReviewDecisionRepository.fromSupabaseClient(client) : null;
}

/** Alle review-beslutninger (tom liste hvis Supabase ikke er konfigurert eller oppslaget feiler). */
export async function loadIngredientReviewDecisions(): Promise<IngredientReviewDecision[]> {
  const repo = getIngredientReviewRepository();
  if (!repo) return [];
  try {
    return await repo.list();
  } catch {
    return [];
  }
}
