import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type { RecipeSubmissionRow, RecipeSubmissionRowStore } from "./recipeSubmissionRow";

const TABLE = "recipe_submissions";

/** Supabase-adapter for `recipe_submissions` (admin-innsendte oppskriftskandidater, ADR 0110). */
export function createSupabaseRecipeSubmissionStore(
  client: SupabaseClient,
): RecipeSubmissionRowStore {
  return {
    async insert(row: RecipeSubmissionRow): Promise<void> {
      const { error } = await client.from(TABLE).insert(row);
      if (error) {
        throw new RepositoryError(`Supabase insert feilet: ${error.message}`);
      }
    },

    async selectById(id: string): Promise<RecipeSubmissionRow | null> {
      const { data, error } = await client.from(TABLE).select("*").eq("id", id).maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as RecipeSubmissionRow | null) ?? null;
    },

    async selectAll(): Promise<RecipeSubmissionRow[]> {
      const { data, error } = await client
        .from(TABLE)
        .select("*")
        .order("created_at", { ascending: false });
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as RecipeSubmissionRow[] | null) ?? [];
    },

    async updateStatus(id: string, status: string, updatedAt: string): Promise<boolean> {
      const { data, error } = await client
        .from(TABLE)
        .update({ status, updated_at: updatedAt })
        .eq("id", id)
        .select("id");
      if (error) {
        throw new RepositoryError(`Supabase update feilet: ${error.message}`);
      }
      return ((data as unknown[] | null) ?? []).length > 0;
    },

    async deleteById(id: string): Promise<boolean> {
      const { data, error } = await client.from(TABLE).delete().eq("id", id).select("id");
      if (error) {
        throw new RepositoryError(`Supabase delete feilet: ${error.message}`);
      }
      return ((data as unknown[] | null) ?? []).length > 0;
    },
  };
}
