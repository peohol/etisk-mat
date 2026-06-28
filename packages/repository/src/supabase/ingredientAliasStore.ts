import type { SupabaseClient } from "@supabase/supabase-js";
import { DuplicateEntityError, RepositoryError } from "../errors";
import type { IngredientAliasRow, IngredientAliasRowStore } from "./ingredientAliasRow";

const TABLE = "ingredient_aliases";
const UNIQUE_VIOLATION = "23505";

/** Supabase-adapter for `ingredient_aliases`. Tynn; validering/policy ligger i repository-laget. */
export function createSupabaseIngredientAliasStore(
  client: SupabaseClient,
): IngredientAliasRowStore {
  return {
    async insert(row: IngredientAliasRow): Promise<void> {
      const { error } = await client.from(TABLE).insert(row);
      if (error) {
        if (error.code === UNIQUE_VIOLATION) {
          throw new DuplicateEntityError("IngredientAlias", row.id);
        }
        throw new RepositoryError(`Supabase insert feilet: ${error.message}`);
      }
    },

    async upsert(row: IngredientAliasRow): Promise<void> {
      const { error } = await client.from(TABLE).upsert(row);
      if (error) {
        throw new RepositoryError(`Supabase upsert feilet: ${error.message}`);
      }
    },

    async selectById(id: string): Promise<IngredientAliasRow | null> {
      const { data, error } = await client.from(TABLE).select("*").eq("id", id).maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as IngredientAliasRow | null) ?? null;
    },

    async selectAll(): Promise<IngredientAliasRow[]> {
      const { data, error } = await client.from(TABLE).select("*");
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as IngredientAliasRow[] | null) ?? [];
    },

    async selectByIngredientId(ingredientId: string): Promise<IngredientAliasRow[]> {
      const { data, error } = await client
        .from(TABLE)
        .select("*")
        .eq("ingredient_id", ingredientId);
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as IngredientAliasRow[] | null) ?? [];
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
