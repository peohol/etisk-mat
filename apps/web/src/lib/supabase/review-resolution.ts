import type { ReviewResolution } from "@etisk-mat/domain";
import { SupabaseReviewResolutionRepository } from "@etisk-mat/repository";
import { createSupabaseAdminClient } from "./admin";

/**
 * Factory + lesehjelper for admins review-resolusjoner (ADR 0102/0103), backet av Supabase via
 * service-role (omgår RLS). Returnerer `null`/tom liste når Supabase ikke er konfigurert (lokal dev),
 * slik at admin-flaten fungerer read-only uten lager. Samme mønster som `recipe-review.ts`.
 */
export function getReviewResolutionRepository(): SupabaseReviewResolutionRepository | null {
  const client = createSupabaseAdminClient();
  return client ? SupabaseReviewResolutionRepository.fromSupabaseClient(client) : null;
}

/** Alle resolusjoner (tom liste hvis Supabase mangler eller kallet feiler). */
export async function loadReviewResolutions(): Promise<ReviewResolution[]> {
  const repo = getReviewResolutionRepository();
  if (!repo) return [];
  try {
    return await repo.list();
  } catch {
    return [];
  }
}
