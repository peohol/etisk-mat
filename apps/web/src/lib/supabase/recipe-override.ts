import { cache } from "react";
import type { RecipeOverride } from "@etisk-mat/domain";
import { SupabaseRecipeOverrideRepository } from "@etisk-mat/repository";
import { createSupabaseAdminClient } from "./admin";

/**
 * Factory + lesehjelper for admin-overlegg på oppskrifter (`RecipeOverride`, ADR 0132), backet av
 * Supabase via service-role (omgår RLS – tabellen har RLS på uten policyer). Returnerer `null`/tom map
 * når Supabase ikke er konfigurert (lokal dev/CI), så flatene degraderer pent. Samme mønster som
 * `ingredient-data-borrow.ts` / `ingredient-substitution.ts`.
 */
export function getRecipeOverrideRepository(): SupabaseRecipeOverrideRepository | null {
  const client = createSupabaseAdminClient();
  return client ? SupabaseRecipeOverrideRepository.fromSupabaseClient(client) : null;
}

/**
 * Alle aktive oppskrifts-overlegg for én forespørsel, som et oppslag `recipeId → RecipeOverride`. Tom
 * map når Supabase mangler eller kallet feiler – kaster aldri. Request-memoisert (`react`-cache), så
 * `publishedRecipeViews()` kan ta en RASK sti (uendrede statiske visninger) når det ikke finnes overlegg.
 */
export const loadActiveRecipeOverrides = cache(
  async (): Promise<ReadonlyMap<string, RecipeOverride>> => {
    const repo = getRecipeOverrideRepository();
    if (!repo) return new Map();
    try {
      const overrides = await repo.list();
      return new Map(overrides.map((override) => [override.recipeId, override]));
    } catch {
      return new Map();
    }
  },
);
