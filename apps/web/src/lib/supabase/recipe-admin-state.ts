import type { RecipeAdminState } from "@etisk-mat/domain";
import { SupabaseRecipeAdminStateRepository } from "@etisk-mat/repository";
import { createSupabaseAdminClient } from "./admin";
import { assertDatabaseOptional, CatalogueUnavailableError } from "./catalogue-unavailable";

/**
 * Server-only tilgang til admins skjul/slett-overlegg for oppskrifter (ADR 0085).
 *
 * `recipe_admin_state` har RLS uten policyer (server-only), så både lesing (på offentlige sider, for
 * å filtrere bort skjulte/slettede oppskrifter) og skriving (admin) går via service_role-klienten –
 * aldri fra nettleseren. Returnerer `null`/tom liste når Supabase ikke er konfigurert (lokalt og
 * i CI), der ingenting skjules.
 */
export function getRecipeAdminStateRepository(): SupabaseRecipeAdminStateRepository | null {
  const client = createSupabaseAdminClient();
  return client ? SupabaseRecipeAdminStateRepository.fromSupabaseClient(client) : null;
}

/**
 * Alle skjul/slett-overlegg. Tom liste uten Supabase. Feiler oppslaget, kastes
 * `CatalogueUnavailableError`, ellers ville skjulte og slettede oppskrifter blitt synlige (#721).
 */
export async function loadRecipeAdminStates(): Promise<RecipeAdminState[]> {
  const repo = getRecipeAdminStateRepository();
  if (!repo) {
    assertDatabaseOptional();
    return [];
  }
  try {
    return await repo.list();
  } catch (error) {
    console.error("Feil ved lesing av skjulte og slettede oppskrifter fra Supabase:", error);
    throw new CatalogueUnavailableError(error);
  }
}
