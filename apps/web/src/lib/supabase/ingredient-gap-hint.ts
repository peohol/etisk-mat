import type { StoredIngredientGapHint } from "@etisk-mat/domain";
import { SupabaseIngredientGapHintRepository } from "@etisk-mat/repository";
import { createSupabaseAdminClient } from "./admin";

/**
 * Factory + lesehjelper for «fyll hull»-hint (Fase 5), backet av Supabase via service-role (omgår RLS
 * – tabellen har RLS på uten policyer). Returnerer `null`/tom liste når Supabase ikke er konfigurert
 * (lokal dev/CI), så flatene degraderer pent. Skriving skjer KUN fra admin-gatede server-actions.
 */
export function getIngredientGapHintRepository(): SupabaseIngredientGapHintRepository | null {
  const client = createSupabaseAdminClient();
  return client ? SupabaseIngredientGapHintRepository.fromSupabaseClient(client) : null;
}

/** Alle lagrede hint (nyeste først). Tom liste når Supabase mangler eller kallet feiler – kaster aldri. */
export async function loadIngredientGapHints(): Promise<StoredIngredientGapHint[]> {
  const repo = getIngredientGapHintRepository();
  if (!repo) return [];
  try {
    return await repo.list();
  } catch {
    return [];
  }
}

/** Hint for én ingrediens, nøklet på dimensjon (til ingredienssidens per-dimensjon-kort). */
export async function loadGapHintsForIngredient(
  ingredientId: string,
): Promise<Map<string, StoredIngredientGapHint>> {
  const all = await loadIngredientGapHints();
  const byDimension = new Map<string, StoredIngredientGapHint>();
  for (const hint of all) {
    if (hint.ingredientId === ingredientId) byDimension.set(hint.dimension, hint);
  }
  return byDimension;
}
