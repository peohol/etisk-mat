import { cache } from "react";
import { deletedIngredientKeys } from "@etisk-mat/domain";
import { SupabaseIngredientAdminStateRepository } from "@etisk-mat/repository";
import { canonicalIngredientId } from "@/data/ingredient-id-bridge";
import { createSupabaseAdminClient } from "./admin";

/**
 * Server-only tilgang til admins slett-overlegg for katalog-ingredienser (ADR 0167). Speiler
 * `recipe-admin-state.ts`.
 *
 * `ingredient_admin_state` har RLS uten policyer (server-only), så både lesing (for å filtrere bort
 * slettede ingredienser fra katalogen) og skriving (admin) går via service_role-klienten – aldri fra
 * nettleseren. Returnerer `null`/tomt sett når Supabase ikke er konfigurert, slik at appen degraderer
 * pent (ingenting filtreres bort) i miljøer uten Supabase.
 */
export function getIngredientAdminStateRepository(): SupabaseIngredientAdminStateRepository | null {
  const client = createSupabaseAdminClient();
  return client ? SupabaseIngredientAdminStateRepository.fromSupabaseClient(client) : null;
}

/**
 * Fixture-id-ene til alle slettede katalog-ingredienser (tomt sett hvis Supabase ikke er
 * tilgjengelig). Request-memoisert (`react`-cache, samme mønster som `loadActiveBorrowExpansion`):
 * flere lesesteder i én forespørsel (katalogen, live-ingrediens-lesingen, søk) deler ett DB-kall.
 */
export const loadDeletedIngredientKeys = cache(async (): Promise<ReadonlySet<string>> => {
  const repo = getIngredientAdminStateRepository();
  if (!repo) return new Set();
  try {
    return new Set([...deletedIngredientKeys(await repo.list())].map(canonicalIngredientId));
  } catch {
    return new Set();
  }
});
