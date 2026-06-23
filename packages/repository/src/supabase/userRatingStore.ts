import type { SupabaseClient } from "@supabase/supabase-js";
import { DuplicateEntityError, RepositoryError } from "../errors";
import type { UserRatingRow, UserRatingRowStore } from "./userRatingRow";

const TABLE = "user_ratings";
const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";

/** Mapper en Postgres-FK-feil (ukjent/slettet oppskrift) til en tydelig RepositoryError. */
function recipeFkError(message: string): RepositoryError {
  return new RepositoryError(`Oppskriften finnes ikke; vurderingen kan ikke lagres (${message}).`);
}

/** Supabase-adapter for `user_ratings`. Upsert av en stemme skjer på (user_id, recipe_id). */
export function createSupabaseUserRatingStore(client: SupabaseClient): UserRatingRowStore {
  return {
    async insert(row: UserRatingRow): Promise<void> {
      const { error } = await client.from(TABLE).insert(row);
      if (error) {
        if (error.code === UNIQUE_VIOLATION) {
          throw new DuplicateEntityError("UserRating", `${row.user_id}/${row.recipe_id}`);
        }
        if (error.code === FOREIGN_KEY_VIOLATION) {
          throw recipeFkError(error.message);
        }
        throw new RepositoryError(`Supabase insert feilet: ${error.message}`);
      }
    },

    async upsertByUserRecipe(row: UserRatingRow): Promise<void> {
      const { error } = await client.from(TABLE).upsert(row, { onConflict: "user_id,recipe_id" });
      if (error) {
        if (error.code === FOREIGN_KEY_VIOLATION) {
          throw recipeFkError(error.message);
        }
        throw new RepositoryError(`Supabase upsert feilet: ${error.message}`);
      }
    },

    async selectById(id: string): Promise<UserRatingRow | null> {
      const { data, error } = await client.from(TABLE).select("*").eq("id", id).maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as UserRatingRow | null) ?? null;
    },

    async selectByRecipe(recipeId: string): Promise<UserRatingRow[]> {
      const { data, error } = await client.from(TABLE).select("*").eq("recipe_id", recipeId);
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as UserRatingRow[] | null) ?? [];
    },

    async selectByRecipes(recipeIds: string[]): Promise<UserRatingRow[]> {
      if (recipeIds.length === 0) return [];
      const { data, error } = await client.from(TABLE).select("*").in("recipe_id", recipeIds);
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as UserRatingRow[] | null) ?? [];
    },

    async selectByUser(userId: string): Promise<UserRatingRow[]> {
      const { data, error } = await client.from(TABLE).select("*").eq("user_id", userId);
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as UserRatingRow[] | null) ?? [];
    },

    async selectAll(): Promise<UserRatingRow[]> {
      const { data, error } = await client.from(TABLE).select("*");
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as UserRatingRow[] | null) ?? [];
    },

    async deleteById(id: string): Promise<boolean> {
      const { data, error } = await client.from(TABLE).delete().eq("id", id).select("id");
      if (error) {
        throw new RepositoryError(`Supabase delete feilet: ${error.message}`);
      }
      return ((data as unknown[] | null) ?? []).length > 0;
    },

    async deleteByUserRecipe(userId: string, recipeId: string): Promise<boolean> {
      const { data, error } = await client
        .from(TABLE)
        .delete()
        .eq("user_id", userId)
        .eq("recipe_id", recipeId)
        .select("id");
      if (error) {
        throw new RepositoryError(`Supabase delete feilet: ${error.message}`);
      }
      return ((data as unknown[] | null) ?? []).length > 0;
    },
  };
}
