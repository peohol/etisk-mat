import type { RecipeSubmission } from "@etisk-mat/domain";
import { SupabaseRecipeSubmissionRepository } from "@etisk-mat/repository";
import { createSupabaseAdminClient } from "./admin";

/**
 * Factory + lesehjelper for admin-innsendte oppskriftskandidater (ADR 0110), backet av Supabase via
 * service-role (omgår RLS). Returnerer `null`/tom liste når Supabase ikke er konfigurert (lokal dev),
 * slik at admin-flaten degraderer pent. Samme mønster som `review-resolution.ts`.
 */
export function getRecipeSubmissionRepository(): SupabaseRecipeSubmissionRepository | null {
  const client = createSupabaseAdminClient();
  return client ? SupabaseRecipeSubmissionRepository.fromSupabaseClient(client) : null;
}

/** Alle innsendinger, nyeste først (tom liste hvis Supabase mangler eller kallet feiler). */
export async function loadRecipeSubmissions(): Promise<RecipeSubmission[]> {
  const repo = getRecipeSubmissionRepository();
  if (!repo) return [];
  try {
    return await repo.list();
  } catch {
    return [];
  }
}
