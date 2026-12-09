import "server-only";
import { createSupabaseAdminClient } from "./admin";

/**
 * Kjøringslåsen for oppskrifter (ADR 0181, tabellen `recipe_rerun_requests`): én rad per oppskrift
 * hver gang en ny kjøring er bedt om, med fingeravtrykket av oppskriftens filer da. Server-only via
 * service_role. Returnerer `null` uten Supabase (lokal dev), så låsen da er av.
 */
export interface RecipeRerunRequest {
  candidateId: string;
  baseline: string;
  requestedAt: string;
}

export interface RecipeRerunRequestStore {
  /** Forespørsler gjort etter `sinceIso`. Kaster ved lagringsfeil. */
  listSince(sinceIso: string): Promise<RecipeRerunRequest[]>;
  /** Lagrer forespørslene. Kaster ved lagringsfeil. */
  insert(
    rows: ReadonlyArray<{ candidateId: string; baseline: string }>,
    requestedBy: string,
  ): Promise<void>;
}

const TABLE = "recipe_rerun_requests";

export function getRecipeRerunRequestStore(): RecipeRerunRequestStore | null {
  const client = createSupabaseAdminClient();
  if (!client) return null;
  return {
    async listSince(sinceIso) {
      const { data, error } = await client
        .from(TABLE)
        .select("candidate_id, baseline, requested_at")
        .gte("requested_at", sinceIso)
        .order("requested_at", { ascending: false })
        .limit(1000);
      if (error) throw new Error(`Kunne ikke lese kjøringslåsene: ${error.message}`);
      return (data ?? []).map((row) => ({
        candidateId: String(row.candidate_id),
        baseline: String(row.baseline),
        requestedAt: String(row.requested_at),
      }));
    },
    async insert(rows, requestedBy) {
      if (rows.length === 0) return;
      const { error } = await client.from(TABLE).insert(
        rows.map((row) => ({
          candidate_id: row.candidateId,
          baseline: row.baseline,
          requested_by: requestedBy,
        })),
      );
      if (error) throw new Error(`Kunne ikke lagre kjøringslåsen: ${error.message}`);
    },
  };
}
