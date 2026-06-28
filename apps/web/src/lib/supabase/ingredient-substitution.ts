import type { IngredientSubstitution } from "@etisk-mat/domain";
import { SupabaseIngredientSubstitutionRepository } from "@etisk-mat/repository";
import { createSupabaseAdminClient } from "./admin";

/**
 * Factory + lesehjelper for oppskrift-scopede ingrediens-substitusjoner (ADR 0124), backet av Supabase
 * via service-role (omgår RLS – tabellen har RLS på uten policyer). Returnerer `null`/tom liste når
 * Supabase ikke er konfigurert (lokal dev/CI), slik at flatene degraderer pent. Samme mønster som
 * `recipe-submission.ts`.
 */
export function getIngredientSubstitutionRepository(): SupabaseIngredientSubstitutionRepository | null {
  const client = createSupabaseAdminClient();
  return client ? SupabaseIngredientSubstitutionRepository.fromSupabaseClient(client) : null;
}

/**
 * Substitusjonene for én oppskrift (DB-uuid), ordnet etter linjeposisjon. Tom liste når Supabase
 * mangler eller kallet feiler – kaster aldri.
 */
export async function loadSubstitutionsForRecipe(
  recipeId: string,
): Promise<IngredientSubstitution[]> {
  const repo = getIngredientSubstitutionRepository();
  if (!repo) return [];
  try {
    return await repo.listByRecipe(recipeId);
  } catch {
    return [];
  }
}
