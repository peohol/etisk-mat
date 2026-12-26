import "server-only";
import { createSupabaseAdminClient } from "./admin";

/**
 * Kjøringslåsen for oppskrifter (ADR 0181, tabellen `recipe_rerun_requests`): én rad per oppskrift og
 * fingeravtrykk av oppskriftens filer. Raden tas atomisk før kjøringen sendes (unik på oppskrift +
 * fingeravtrykk). Server-only via service_role. Returnerer `null` uten Supabase (lokal dev), så låsen
 * da er av.
 */
export interface RecipeRerunRequest {
  candidateId: string;
  baseline: string;
  requestedAt: string;
}

export interface RecipeRerunRequestStore {
  /** Forespørsler gjort etter `sinceIso`, nyeste først. Kaster ved lagringsfeil. */
  listSince(sinceIso: string): Promise<RecipeRerunRequest[]>;
  /**
   * Tar låsen for alt som skal med i én kjøring, med samme `requestedAt`: rydder først rader for de samme
   * filene fra kjøringer som er ferdige (til og med `finishedUntilIso`), og setter så inn én rad per
   * gjenstand der ingen har samme fingeravtrykk. Eldre rader med andre fingeravtrykk beholdes som
   * historikk. Returnerer radene som ble satt inn (de andre kjører alt). Kaster ved lagringsfeil.
   */
  claim(
    rows: ReadonlyArray<{ candidateId: string; baseline: string }>,
    requestedBy: string,
    finishedUntilIso: string,
  ): Promise<Array<{ id: string; candidateId: string }>>;
  /** Slipper egne låser (kjøringen ble ikke sendt). Kaster ved lagringsfeil. */
  release(ids: readonly string[]): Promise<void>;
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
    async claim(rows, requestedBy, finishedUntilIso) {
      if (rows.length === 0) return [];
      const finished = await client
        .from(TABLE)
        .delete()
        .in(
          "candidate_id",
          rows.map((row) => row.candidateId),
        )
        .in(
          "baseline",
          rows.map((row) => row.baseline),
        )
        .lte("requested_at", finishedUntilIso);
      if (finished.error) {
        throw new Error(`Kunne ikke rydde ferdige kjøringslåser: ${finished.error.message}`);
      }
      const { data, error } = await client
        .from(TABLE)
        .upsert(
          rows.map((row) => ({
            candidate_id: row.candidateId,
            baseline: row.baseline,
            requested_by: requestedBy,
          })),
          { onConflict: "candidate_id,baseline", ignoreDuplicates: true },
        )
        .select("id, candidate_id");
      if (error) throw new Error(`Kunne ikke ta kjøringslåsen: ${error.message}`);
      return (data ?? []).map((row) => ({
        id: String(row.id),
        candidateId: String(row.candidate_id),
      }));
    },
    async release(ids) {
      if (ids.length === 0) return;
      const { error } = await client
        .from(TABLE)
        .delete()
        .in("id", [...ids]);
      if (error) throw new Error(`Kunne ikke slippe kjøringslåsen: ${error.message}`);
    },
  };
}
