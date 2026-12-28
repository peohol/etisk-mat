import type { SupabaseClient } from "@supabase/supabase-js";
import { DuplicateEntityError, RepositoryError } from "../errors";
import type { RecipeIngredientRow, RecipeRow, RecipeRowStore, StoredRecipe } from "./recipeRow";

const RECIPES = "recipes";
const RECIPE_INGREDIENTS = "recipe_ingredients";
const UNIQUE_VIOLATION = "23505";

/** DB-rad for en linje (med recipe_id/position som lagringen styrer). */
interface RecipeIngredientDbRow extends RecipeIngredientRow {
  recipe_id: string;
  position: number;
}

function toLine(row: RecipeIngredientDbRow): RecipeIngredientRow {
  return {
    ingredient_id: row.ingredient_id,
    display_quantity: row.display_quantity,
    display_quantity_min: row.display_quantity_min,
    display_unit: row.display_unit,
    canonical_quantity: row.canonical_quantity,
    canonical_unit: row.canonical_unit,
    note: row.note,
    section: row.section,
    optional: row.optional,
    sub_recipe_id: row.sub_recipe_id,
    counted_unit: row.counted_unit,
    form: row.form,
    edible_fraction: row.edible_fraction,
    edible_fraction_food_id: row.edible_fraction_food_id,
    edible_fraction_ean: row.edible_fraction_ean,
    coating_role: row.coating_role,
    line_details: row.line_details,
  };
}

/**
 * Supabase-adapter for `recipes` + `recipe_ingredients`.
 *
 * Skriving (insert/upsert) går via transaksjonelle Postgres-funksjoner
 * (`insert_recipe_with_ingredients` / `upsert_recipe_with_ingredients`), slik at oppskriftsraden
 * og linjene lagres ATOMISK. Lesing henter linjene ordnet etter `position`.
 */
export function createSupabaseRecipeStore(client: SupabaseClient): RecipeRowStore {
  return {
    async insert(row: RecipeRow, lines: RecipeIngredientRow[]): Promise<void> {
      const { error } = await client.rpc("insert_recipe_with_ingredients", {
        recipe: row,
        lines,
      });
      if (error) {
        if (error.code === UNIQUE_VIOLATION) {
          throw new DuplicateEntityError("Recipe", row.id);
        }
        throw new RepositoryError(
          `Supabase insert_recipe_with_ingredients feilet: ${error.message}`,
        );
      }
    },

    async upsert(row: RecipeRow, lines: RecipeIngredientRow[]): Promise<void> {
      const { error } = await client.rpc("upsert_recipe_with_ingredients", {
        recipe: row,
        lines,
      });
      if (error) {
        throw new RepositoryError(
          `Supabase upsert_recipe_with_ingredients feilet: ${error.message}`,
        );
      }
    },

    async selectById(id: string): Promise<StoredRecipe | null> {
      const { data, error } = await client.from(RECIPES).select("*").eq("id", id).maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      const row = (data as RecipeRow | null) ?? null;
      if (row === null) {
        return null;
      }
      const { data: lineData, error: lineError } = await client
        .from(RECIPE_INGREDIENTS)
        .select("*")
        .eq("recipe_id", id)
        .order("position");
      if (lineError) {
        throw new RepositoryError(
          `Supabase select (recipe_ingredients) feilet: ${lineError.message}`,
        );
      }
      const lines = ((lineData as RecipeIngredientDbRow[] | null) ?? []).map(toLine);
      return { row, lines };
    },

    async selectAll(): Promise<StoredRecipe[]> {
      const { data, error } = await client.from(RECIPES).select("*");
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      const rows = (data as RecipeRow[] | null) ?? [];
      const { data: lineData, error: lineError } = await client
        .from(RECIPE_INGREDIENTS)
        .select("*")
        .order("recipe_id")
        .order("position");
      if (lineError) {
        throw new RepositoryError(
          `Supabase select (recipe_ingredients) feilet: ${lineError.message}`,
        );
      }
      const byRecipe = new Map<string, RecipeIngredientRow[]>();
      for (const dbRow of (lineData as RecipeIngredientDbRow[] | null) ?? []) {
        const list = byRecipe.get(dbRow.recipe_id) ?? [];
        list.push(toLine(dbRow));
        byRecipe.set(dbRow.recipe_id, list);
      }
      return rows.map((row) => ({ row, lines: byRecipe.get(row.id) ?? [] }));
    },

    async deleteById(id: string): Promise<boolean> {
      // recipe_ingredients slettes via ON DELETE CASCADE.
      const { data, error } = await client.from(RECIPES).delete().eq("id", id).select("id");
      if (error) {
        throw new RepositoryError(`Supabase delete feilet: ${error.message}`);
      }
      return ((data as unknown[] | null) ?? []).length > 0;
    },
  };
}
