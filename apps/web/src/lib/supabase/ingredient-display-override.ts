import { cache } from "react";
import type { IngredientDisplayOverride } from "@etisk-mat/domain";
import { indexIngredientDisplayOverrides } from "@etisk-mat/domain";
import { SupabaseIngredientDisplayOverrideRepository } from "@etisk-mat/repository";
import { onCanonicalIngredientId } from "@/data/ingredient-id-bridge";
import { createSupabaseAdminClient } from "./admin";

/**
 * Factory + lesehjelper for admin-redigerte visningsnavn/kategorier (ADR 0152-mønster), backet av
 * Supabase via service-role (omgår RLS – tabellen har RLS på uten policyer). Returnerer `null`/tom
 * verdi når Supabase ikke er konfigurert (lokal dev/CI), slik at flatene degraderer pent. Samme mønster
 * som `ingredient-welfare-source.ts` og `ingredient-data-borrow.ts`.
 */
export function getIngredientDisplayOverrideRepository(): SupabaseIngredientDisplayOverrideRepository | null {
  const client = createSupabaseAdminClient();
  return client ? SupabaseIngredientDisplayOverrideRepository.fromSupabaseClient(client) : null;
}

/** Alle lagrede visningsoverlegg, ordnet etter ingrediens-id. `null` når de ikke kan leses (fail closed). */
export async function loadIngredientDisplayOverridesStrict(): Promise<
  IngredientDisplayOverride[] | null
> {
  const repo = getIngredientDisplayOverrideRepository();
  if (!repo) return null;
  try {
    return onCanonicalIngredientId(await repo.list());
  } catch {
    return null;
  }
}

/** Som over, men tom liste når Supabase mangler eller kallet feiler – kaster aldri. */
export async function loadIngredientDisplayOverrides(): Promise<IngredientDisplayOverride[]> {
  return (await loadIngredientDisplayOverridesStrict()) ?? [];
}

/**
 * Aktive visningsoverlegg for én forespørsel som et raskt oppslag (ingrediens-id → overlegg).
 * Request-memoisert (`react`-cache): samme Map returneres innen én forespørsel, så katalog-,
 * listeside- og detaljside-lasten deler ÉN DB-lesing. Tom Map når ingen overlegg finnes (rask sti).
 */
export const loadActiveDisplayOverrides = cache(
  async (): Promise<Map<string, IngredientDisplayOverride>> => {
    return indexIngredientDisplayOverrides(await loadIngredientDisplayOverrides());
  },
);
