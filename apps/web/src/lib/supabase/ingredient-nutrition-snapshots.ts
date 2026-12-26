import { cache } from "react";
import {
  nutritionSnapshotData,
  orderedBySnapshotUse,
  SnapshotUse,
  type IngredientNutritionSnapshot,
} from "@etisk-mat/matvaretabellen";
import { SupabaseIngredientNutritionSnapshotRepository } from "@etisk-mat/repository";
import type { NutritionSnapshotEntry } from "@/data/ingredient-data-borrow";
import { onCanonicalIngredientId } from "@/data/ingredient-id-bridge";
import { createSupabaseAdminClient } from "./admin";

/**
 * Versjonerte Matvaretabellen-rader i databasen (ADR 0185), via service-role (RLS på uten policyer).
 * `null` når Supabase ikke er konfigurert (lokal dev/CI).
 */
export function getIngredientNutritionSnapshotRepository(): SupabaseIngredientNutritionSnapshotRepository | null {
  const client = createSupabaseAdminClient();
  return client ? SupabaseIngredientNutritionSnapshotRepository.fromSupabaseClient(client) : null;
}

/**
 * Gjeldende rader, lest strengt: `null` når databasen mangler eller ikke kan leses (fail closed). Uten
 * `uses` bare næringsradene; radene som bare låner bort vekt (#723), må bes om.
 */
export async function loadCurrentNutritionSnapshotsStrict(
  uses?: readonly SnapshotUse[],
): Promise<IngredientNutritionSnapshot[] | null> {
  const repo = getIngredientNutritionSnapshotRepository();
  if (!repo) return null;
  try {
    return onCanonicalIngredientId(await repo.listCurrent(uses), (row) => row.usedFor);
  } catch {
    return null;
  }
}

/**
 * Gjeldende rader ferdig mappet til næringsbevis, for én forespørsel. Tom liste når databasen mangler
 * eller feiler (da gjelder korpuset og lånene alene). En rad som ikke kan mappes, hoppes over.
 */
export const loadActiveNutritionSnapshots = cache(async (): Promise<NutritionSnapshotEntry[]> =>
  toNutritionSnapshotEntries(
    (await loadCurrentNutritionSnapshotsStrict(SnapshotUse.options)) ?? [],
  ),
);

/** Mapper lagrede rader til bevis og vekter, næringsradene først. En rad som ikke kan mappes, hoppes over. */
export function toNutritionSnapshotEntries(
  snapshots: readonly IngredientNutritionSnapshot[],
): NutritionSnapshotEntry[] {
  const entries: NutritionSnapshotEntry[] = [];
  for (const snapshot of orderedBySnapshotUse(snapshots)) {
    try {
      entries.push({
        id: snapshot.id,
        ingredientId: snapshot.ingredientId,
        ...nutritionSnapshotData(snapshot),
      });
    } catch {
      // Ugyldig rådata: telles ikke som næring.
    }
  }
  return entries;
}
