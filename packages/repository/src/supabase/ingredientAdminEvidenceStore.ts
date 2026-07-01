import type { EvidenceItem } from "@etisk-mat/domain";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";

const INGREDIENT_ADMIN_EVIDENCE = "ingredient_admin_evidence";

/** Rå rad slik `ingredient_admin_evidence` lagrer den (bevis-jsonb + row-metadata). */
export interface IngredientAdminEvidenceRow {
  id: string;
  subject_id: string;
  dimension: string;
  evidence: unknown;
}

/** Lese-/skrive-port for admin-godkjente bevis (så repository-laget er testbart uten Supabase). */
export interface IngredientAdminEvidenceRowStore {
  replaceForSubjectDimension(
    subjectId: string,
    dimension: string,
    items: readonly EvidenceItem[],
  ): Promise<void>;
  deleteForSubjectDimension(subjectId: string, dimension: string): Promise<void>;
  selectAll(): Promise<IngredientAdminEvidenceRow[]>;
}

/**
 * Supabase-adapter for `ingredient_admin_evidence` (ADR 0113/0147). Skriving går via de atomiske RPC-ene
 * `replace_ingredient_admin_evidence` / `delete_ingredient_admin_evidence_for` (service_role). Lesing
 * henter alle bevis ordnet etter ingrediens-id.
 */
export function createSupabaseIngredientAdminEvidenceStore(
  client: SupabaseClient,
): IngredientAdminEvidenceRowStore {
  return {
    async replaceForSubjectDimension(subjectId, dimension, items): Promise<void> {
      const { error } = await client.rpc("replace_ingredient_admin_evidence", {
        p_subject_id: subjectId,
        p_dimension: dimension,
        items,
      });
      if (error) {
        throw new RepositoryError(`Supabase replace_ingredient_admin_evidence feilet: ${error.message}`);
      }
    },

    async deleteForSubjectDimension(subjectId, dimension): Promise<void> {
      const { error } = await client.rpc("delete_ingredient_admin_evidence_for", {
        p_subject_id: subjectId,
        p_dimension: dimension,
      });
      if (error) {
        throw new RepositoryError(
          `Supabase delete_ingredient_admin_evidence_for feilet: ${error.message}`,
        );
      }
    },

    async selectAll(): Promise<IngredientAdminEvidenceRow[]> {
      const { data, error } = await client
        .from(INGREDIENT_ADMIN_EVIDENCE)
        .select("*")
        .order("subject_id");
      if (error) {
        throw new RepositoryError(
          `Supabase select (ingredient_admin_evidence) feilet: ${error.message}`,
        );
      }
      return (data ?? []) as IngredientAdminEvidenceRow[];
    },
  };
}
