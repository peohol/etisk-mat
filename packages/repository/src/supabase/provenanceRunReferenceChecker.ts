import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";

const PROVENANCE_RUNS = "provenance_runs";

/**
 * Liten, delt referansesjekk-port: finnes en gitt ProvenanceRun? Brukes av repositoryer som
 * kobler produserte entiteter til en kjøring (Ingredient/Recipe/EvidenceItem). Bevisst smal –
 * ikke et generisk referansesystem. Kan testes med en enkel fake.
 */
export interface ProvenanceRunReferenceChecker {
  provenanceRunExists(id: string): Promise<boolean>;
}

/** Supabase-backet sjekk: lett spørring mot `provenance_runs`. */
export function createSupabaseProvenanceRunReferenceChecker(
  client: SupabaseClient,
): ProvenanceRunReferenceChecker {
  return {
    async provenanceRunExists(id: string): Promise<boolean> {
      const { data, error } = await client
        .from(PROVENANCE_RUNS)
        .select("id")
        .eq("id", id)
        .maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select (provenance_runs) feilet: ${error.message}`);
      }
      return data !== null;
    },
  };
}
