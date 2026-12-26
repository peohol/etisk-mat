import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type {
  RecipeReviewDecisionRow,
  RecipeReviewDecisionRowStore,
} from "./recipeReviewDecisionRow";

const TABLE = "recipe_review_decisions";

/** Supabase-adapter for `recipe_review_decisions`. Upsert skjer på `candidate_id`. */
export function createSupabaseRecipeReviewDecisionStore(
  client: SupabaseClient,
): RecipeReviewDecisionRowStore {
  return {
    async upsertByCandidate(row: RecipeReviewDecisionRow): Promise<void> {
      const { error } = await client.from(TABLE).upsert(row, { onConflict: "candidate_id" });
      if (error) {
        throw new RepositoryError(`Supabase upsert feilet: ${error.message}`);
      }
    },

    async insertIfAbsent(row: RecipeReviewDecisionRow): Promise<boolean> {
      const { data, error } = await client
        .from(TABLE)
        .upsert(row, { onConflict: "candidate_id", ignoreDuplicates: true })
        .select("id");
      if (error) {
        throw new RepositoryError(`Supabase insert feilet: ${error.message}`);
      }
      return ((data as unknown[] | null) ?? []).length > 0;
    },

    async replaceById(previousId: string, row: RecipeReviewDecisionRow): Promise<boolean> {
      const { data, error } = await client
        .from(TABLE)
        .update(row)
        .eq("id", previousId)
        .eq("candidate_id", row.candidate_id)
        .select("id");
      if (error) {
        throw new RepositoryError(`Supabase update feilet: ${error.message}`);
      }
      return ((data as unknown[] | null) ?? []).length > 0;
    },

    async selectById(id: string): Promise<RecipeReviewDecisionRow | null> {
      const { data, error } = await client.from(TABLE).select("*").eq("id", id).maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as RecipeReviewDecisionRow | null) ?? null;
    },

    async selectByCandidate(candidateId: string): Promise<RecipeReviewDecisionRow | null> {
      const { data, error } = await client
        .from(TABLE)
        .select("*")
        .eq("candidate_id", candidateId)
        .maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as RecipeReviewDecisionRow | null) ?? null;
    },

    async selectAll(): Promise<RecipeReviewDecisionRow[]> {
      const { data, error } = await client.from(TABLE).select("*");
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as RecipeReviewDecisionRow[] | null) ?? [];
    },

    async deleteByCandidate(candidateId: string): Promise<boolean> {
      const { data, error } = await client
        .from(TABLE)
        .delete()
        .eq("candidate_id", candidateId)
        .select("id");
      if (error) {
        throw new RepositoryError(`Supabase delete feilet: ${error.message}`);
      }
      return ((data as unknown[] | null) ?? []).length > 0;
    },
  };
}
