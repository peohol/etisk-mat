import { cache } from "react";
import type { Ingredient, IngredientPriceSnapshot } from "@etisk-mat/domain";
import {
  SupabaseIngredientPriceSnapshotRepository,
  SupabaseIngredientRepository,
} from "@etisk-mat/repository";
import type { PriceExpansion } from "@etisk-mat/public-data";
import { activePrices, needsDatabaseCategories } from "@/data/active-prices";
import { ingredientIdentity, onCanonicalIngredientId } from "@/data/ingredient-id-bridge";
import { createSupabaseAdminClient } from "./admin";

/**
 * Versjonerte prisrader (ADR 0177, pris) via service-role (tabellen har RLS uten policyer). `null` når
 * Supabase ikke er konfigurert (lokal utvikling/CI), så flatene faller tilbake til det committede
 * snapshotet.
 */
export function getIngredientPriceSnapshotRepository(): SupabaseIngredientPriceSnapshotRepository | null {
  const client = createSupabaseAdminClient();
  return client ? SupabaseIngredientPriceSnapshotRepository.fromSupabaseClient(client) : null;
}

/** Gjeldende prisrad per ingrediens. Tom liste når Supabase mangler eller kallet feiler – kaster aldri. */
export async function loadIngredientPriceSnapshots(): Promise<IngredientPriceSnapshot[]> {
  const repo = getIngredientPriceSnapshotRepository();
  if (!repo) return [];
  try {
    return onCanonicalIngredientId(await repo.listCurrent());
  } catch {
    return [];
  }
}

const loadDatabaseIngredients = cache(async (): Promise<Ingredient[]> => {
  const client = createSupabaseAdminClient();
  if (!client) return [];
  try {
    const rows = await SupabaseIngredientRepository.fromSupabaseClient(client).list();
    return rows.map((row) => ({ ...row, id: ingredientIdentity.canonicalIdForRow(row) }));
  } catch {
    return []; // Prisen justeres da med indeksen for alle matvarer.
  }
});

/** Prisgrunnlaget fra gitte prisrader. Leser kategorier fra databasen bare når en rad trenger det. */
export async function pricesFromSnapshots(
  snapshots: readonly IngredientPriceSnapshot[],
): Promise<PriceExpansion> {
  return activePrices(snapshots, {
    databaseIngredients: needsDatabaseCategories(snapshots) ? await loadDatabaseIngredients() : [],
  });
}

/**
 * Prisgrunnlaget for denne forespørselen: gjeldende DB-rad per ingrediens foran det committede
 * snapshotet, med gamle priser justert til i dag. Request-memoisert, så skåring, ingrediensside og hull-oversikt ser samme grunnlag.
 */
export const loadActivePriceExpansion = cache(async (): Promise<PriceExpansion> =>
  pricesFromSnapshots(await loadIngredientPriceSnapshots()),
);
