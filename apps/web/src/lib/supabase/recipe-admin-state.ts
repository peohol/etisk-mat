import type { RecipeAdminState } from "@etisk-mat/domain";
import { SupabaseRecipeAdminStateRepository } from "@etisk-mat/repository";
import { createSupabaseAdminClient } from "./admin";

/**
 * Server-only tilgang til admins skjul/slett-overlegg for oppskrifter (ADR 0082).
 *
 * `recipe_admin_state` har RLS uten policyer (server-only), så både lesing (på offentlige sider, for
 * å filtrere bort skjulte/slettede oppskrifter) og skriving (admin) går via service_role-klienten –
 * aldri fra nettleseren. Returnerer `null`/tom liste når Supabase ikke er konfigurert, slik at appen
 * degraderer pent (ingenting skjules) i miljøer uten Supabase.
 */
export function getRecipeAdminStateRepository(): SupabaseRecipeAdminStateRepository | null {
  const client = createSupabaseAdminClient();
  return client ? SupabaseRecipeAdminStateRepository.fromSupabaseClient(client) : null;
}

/** Alle skjul/slett-overlegg (tom liste hvis Supabase ikke er konfigurert eller oppslaget feiler). */
export async function loadRecipeAdminStates(): Promise<RecipeAdminState[]> {
  const repo = getRecipeAdminStateRepository();
  if (!repo) return [];
  try {
    return await repo.list();
  } catch {
    return [];
  }
}
