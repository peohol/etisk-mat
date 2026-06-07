import type { SupabaseClient } from "@supabase/supabase-js";
import { DuplicateEntityError, RepositoryError } from "../errors";
import type { IngredientRow, IngredientRowStore, StoredIngredient } from "./ingredientRow";

const INGREDIENTS = "ingredients";
const INGREDIENT_EVIDENCE = "ingredient_evidence";
const UNIQUE_VIOLATION = "23505";

interface EvidenceLinkRow {
  ingredient_id: string;
  evidence_id: string;
}

/**
 * Supabase-adapter for `ingredients` + `ingredient_evidence`. Tynn; validering/policy ligger
 * i repository-laget. Bevis-koblingene skrives/leses som egne rader i koblingstabellen.
 */
export function createSupabaseIngredientStore(client: SupabaseClient): IngredientRowStore {
  async function replaceEvidenceLinks(ingredientId: string, evidenceIds: string[]): Promise<void> {
    const { error: deleteError } = await client
      .from(INGREDIENT_EVIDENCE)
      .delete()
      .eq("ingredient_id", ingredientId);
    if (deleteError) {
      throw new RepositoryError(`Supabase delete (ingredient_evidence) feilet: ${deleteError.message}`);
    }
    if (evidenceIds.length === 0) {
      return;
    }
    const links: EvidenceLinkRow[] = evidenceIds.map((evidenceId) => ({
      ingredient_id: ingredientId,
      evidence_id: evidenceId,
    }));
    const { error: insertError } = await client.from(INGREDIENT_EVIDENCE).insert(links);
    if (insertError) {
      throw new RepositoryError(`Supabase insert (ingredient_evidence) feilet: ${insertError.message}`);
    }
  }

  return {
    async insert(row: IngredientRow, evidenceIds: string[]): Promise<void> {
      const { error } = await client.from(INGREDIENTS).insert(row);
      if (error) {
        if (error.code === UNIQUE_VIOLATION) {
          throw new DuplicateEntityError("Ingredient", row.id);
        }
        throw new RepositoryError(`Supabase insert feilet: ${error.message}`);
      }
      await replaceEvidenceLinks(row.id, evidenceIds);
    },

    async upsert(row: IngredientRow, evidenceIds: string[]): Promise<void> {
      const { error } = await client.from(INGREDIENTS).upsert(row);
      if (error) {
        throw new RepositoryError(`Supabase upsert feilet: ${error.message}`);
      }
      await replaceEvidenceLinks(row.id, evidenceIds);
    },

    async selectById(id: string): Promise<StoredIngredient | null> {
      const { data, error } = await client.from(INGREDIENTS).select("*").eq("id", id).maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      const row = (data as IngredientRow | null) ?? null;
      if (row === null) {
        return null;
      }
      const { data: links, error: linkError } = await client
        .from(INGREDIENT_EVIDENCE)
        .select("evidence_id")
        .eq("ingredient_id", id);
      if (linkError) {
        throw new RepositoryError(`Supabase select (ingredient_evidence) feilet: ${linkError.message}`);
      }
      const evidenceIds = ((links as { evidence_id: string }[] | null) ?? []).map((l) => l.evidence_id);
      return { row, evidenceIds };
    },

    async selectAll(): Promise<StoredIngredient[]> {
      const { data, error } = await client.from(INGREDIENTS).select("*");
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      const rows = (data as IngredientRow[] | null) ?? [];
      const { data: links, error: linkError } = await client
        .from(INGREDIENT_EVIDENCE)
        .select("ingredient_id, evidence_id");
      if (linkError) {
        throw new RepositoryError(`Supabase select (ingredient_evidence) feilet: ${linkError.message}`);
      }
      const byIngredient = new Map<string, string[]>();
      for (const link of (links as EvidenceLinkRow[] | null) ?? []) {
        const list = byIngredient.get(link.ingredient_id) ?? [];
        list.push(link.evidence_id);
        byIngredient.set(link.ingredient_id, list);
      }
      return rows.map((row) => ({ row, evidenceIds: byIngredient.get(row.id) ?? [] }));
    },

    async deleteById(id: string): Promise<boolean> {
      // ingredient_evidence slettes via ON DELETE CASCADE.
      const { data, error } = await client.from(INGREDIENTS).delete().eq("id", id).select("id");
      if (error) {
        throw new RepositoryError(`Supabase delete feilet: ${error.message}`);
      }
      return ((data as unknown[] | null) ?? []).length > 0;
    },
  };
}
