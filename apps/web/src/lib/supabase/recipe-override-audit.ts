import type { RecipeOverrideAuditEntry } from "@etisk-mat/domain";
import { SupabaseRecipeOverrideAuditRepository } from "@etisk-mat/repository";
import { createSupabaseAdminClient } from "./admin";

/**
 * Factory + lesehjelper for den append-only oppskrifts-overlegg-audit-loggen (ADR 0132 slice 6), backet
 * av Supabase via service-role (omgår RLS – tabellen har RLS på uten policyer). Returnerer `null`/tom
 * liste når Supabase ikke er konfigurert (lokal dev/CI), så flatene degraderer pent. Speiler
 * `recipe-override.ts` / `review-resolution.ts`.
 */
export function getRecipeOverrideAuditRepository(): SupabaseRecipeOverrideAuditRepository | null {
  const client = createSupabaseAdminClient();
  return client ? SupabaseRecipeOverrideAuditRepository.fromSupabaseClient(client) : null;
}

/** Audit-historikken for én oppskrift, nyeste først (tom liste hvis Supabase mangler/kallet feiler). */
export async function loadOverrideAuditForRecipe(
  recipeId: string,
): Promise<RecipeOverrideAuditEntry[]> {
  const repo = getRecipeOverrideAuditRepository();
  if (!repo) return [];
  try {
    return await repo.listByRecipe(recipeId);
  } catch {
    return [];
  }
}
