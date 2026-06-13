import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type {
  IngredientReviewDecisionRow,
  IngredientReviewDecisionRowStore,
} from "./ingredientReviewDecisionRow";

const TABLE = "ingredient_review_decisions";

/** Supabase-adapter for `ingredient_review_decisions`. Upsert skjer på `ingredient_id`. */
export function createSupabaseIngredientReviewDecisionStore(
  client: SupabaseClient,
): IngredientReviewDecisionRowStore {
  return {
    async upsertByIngredient(row: IngredientReviewDecisionRow): Promise<void> {
      const { error } = await client.from(TABLE).upsert(row, { onConflict: "ingredient_id" });
      if (error) {
        throw new RepositoryError(`Supabase upsert feilet: ${error.message}`);
      }
    },

    async selectById(id: string): Promise<IngredientReviewDecisionRow | null> {
      const { data, error } = await client.from(TABLE).select("*").eq("id", id).maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as IngredientReviewDecisionRow | null) ?? null;
    },

    async selectByIngredient(ingredientId: string): Promise<IngredientReviewDecisionRow | null> {
      const { data, error } = await client
        .from(TABLE)
        .select("*")
        .eq("ingredient_id", ingredientId)
        .maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as IngredientReviewDecisionRow | null) ?? null;
    },

    async selectAll(): Promise<IngredientReviewDecisionRow[]> {
      const { data, error } = await client.from(TABLE).select("*");
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as IngredientReviewDecisionRow[] | null) ?? [];
    },

    async deleteByIngredient(ingredientId: string): Promise<boolean> {
      const { data, error } = await client
        .from(TABLE)
        .delete()
        .eq("ingredient_id", ingredientId)
        .select("id");
      if (error) {
        throw new RepositoryError(`Supabase delete feilet: ${error.message}`);
      }
      return ((data as unknown[] | null) ?? []).length > 0;
    },
  };
}
