import { cache } from "react";
import type { IngredientPriceSnapshot } from "@etisk-mat/domain";
import { SupabaseIngredientPriceSnapshotRepository } from "@etisk-mat/repository";
import type { PriceExpansion } from "@etisk-mat/public-data";
import { activePrices } from "@/data/active-prices";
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
 * snapshotet, med gamle priser justert til i dag. Request-memoisert, så skåring, ingrediensside og hull-oversikt ser samme grunnlag.
 */
export const loadActivePriceExpansion = cache(async (): Promise<PriceExpansion> =>
  activePrices(await loadIngredientPriceSnapshots()),
);
