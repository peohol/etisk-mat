import type { IngredientDataBorrow } from "@etisk-mat/domain";
import { SupabaseIngredientDataBorrowRepository } from "@etisk-mat/repository";
import { createSupabaseAdminClient } from "./admin";

/**
 * Factory + lesehjelper for deklarative datalån (ADR 0130/0131), backet av Supabase via service-role
 * (omgår RLS – tabellen har RLS på uten policyer). Returnerer `null`/tom liste når Supabase ikke er
 * konfigurert (lokal dev/CI), slik at flatene degraderer pent. Samme mønster som `ingredient-substitution.ts`.
 */
export function getIngredientDataBorrowRepository(): SupabaseIngredientDataBorrowRepository | null {
  const client = createSupabaseAdminClient();
  return client ? SupabaseIngredientDataBorrowRepository.fromSupabaseClient(client) : null;
}

/**
 * Alle lagrede datalån, ordnet etter låntaker-id. Tom liste når Supabase mangler eller kallet feiler
 * – kaster aldri.
 */
export async function loadIngredientDataBorrows(): Promise<IngredientDataBorrow[]> {
  const repo = getIngredientDataBorrowRepository();
  if (!repo) return [];
  try {
    return await repo.list();
  } catch {
    return [];
  }
}
