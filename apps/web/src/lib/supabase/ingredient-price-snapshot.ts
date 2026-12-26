import { cache } from "react";
import type { IngredientPriceSnapshot } from "@etisk-mat/domain";
import { SupabaseIngredientPriceSnapshotRepository } from "@etisk-mat/repository";
import {
  expandPriceSnapshots,
  SEED_PRICE_EXPANSION,
  type PriceExpansion,
} from "@etisk-mat/public-data";
import { onCanonicalIngredientId } from "@/data/ingredient-id-bridge";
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

/**
 * Prisgrunnlaget for denne forespørselen: gjeldende DB-rad per ingrediens foran det committede
 * snapshotet. Request-memoisert, så skåring, ingrediensside og hull-oversikt ser samme grunnlag.
 */
export const loadActivePriceExpansion = cache(async (): Promise<PriceExpansion> => {
  const snapshots = await loadIngredientPriceSnapshots();
  return snapshots.length === 0 ? SEED_PRICE_EXPANSION : expandPriceSnapshots(snapshots);
});
