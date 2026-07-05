import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type {
  FoodCategoryRow,
  FoodCategoryRowStore,
  IngredientCategoryPlacementRow,
} from "./foodCategoryRow";

const FOOD_CATEGORIES = "food_categories";
const INGREDIENT_CATEGORY_PLACEMENTS = "ingredient_category_placements";

/**
 * Supabase-adapter for matvarekategoriene (`food_categories`) og de eksplisitte plasseringene
 * (`ingredient_category_placements`). All skriving går via de atomiske RPC-ene (service_role); lesing
 * henter alle rader ordnet (kategorier etter rekkefølge, plasseringer etter ingrediens-id).
 */
export function createSupabaseFoodCategoryStore(client: SupabaseClient): FoodCategoryRowStore {
  return {
    async selectAllCategories(): Promise<FoodCategoryRow[]> {
      const { data, error } = await client
        .from(FOOD_CATEGORIES)
        .select("*")
        .order("sort_order")
        .order("name");
      if (error) {
        throw new RepositoryError(`Supabase select (food_categories) feilet: ${error.message}`);
      }
      return (data ?? []) as FoodCategoryRow[];
    },

    async createCategory(name: string): Promise<FoodCategoryRow> {
      const { data, error } = await client.rpc("create_food_category", { p_name: name });
      if (error) {
        throw new RepositoryError(`Supabase create_food_category feilet: ${error.message}`);
      }
      // Funksjonen returnerer den nye raden (komposittype). Supabase kan gi den som objekt eller
      // ett-elements liste avhengig av driver – håndter begge.
      const row = (Array.isArray(data) ? data[0] : data) as FoodCategoryRow | null;
      if (!row) {
        throw new RepositoryError("Supabase create_food_category returnerte ingen rad.");
      }
      return row;
    },

    async renameCategory(id: string, name: string): Promise<void> {
      const { error } = await client.rpc("rename_food_category", { p_id: id, p_name: name });
      if (error) {
        throw new RepositoryError(`Supabase rename_food_category feilet: ${error.message}`);
      }
    },

    async reorderCategories(ids: string[]): Promise<void> {
      const { error } = await client.rpc("reorder_food_categories", { p_ids: ids });
      if (error) {
        throw new RepositoryError(`Supabase reorder_food_categories feilet: ${error.message}`);
      }
    },

    async setAgentInstructions(id: string, instructions: string | null): Promise<void> {
      const { error } = await client.rpc("set_food_category_agent_instructions", {
        p_id: id,
        p_instructions: instructions,
      });
      if (error) {
        throw new RepositoryError(
          `Supabase set_food_category_agent_instructions feilet: ${error.message}`,
        );
      }
    },

    async deleteCategory(id: string): Promise<void> {
      const { error } = await client.rpc("delete_food_category", { p_id: id });
      if (error) {
        throw new RepositoryError(`Supabase delete_food_category feilet: ${error.message}`);
      }
    },

    async selectAllPlacements(): Promise<IngredientCategoryPlacementRow[]> {
      const { data, error } = await client
        .from(INGREDIENT_CATEGORY_PLACEMENTS)
        .select("*")
        .order("ingredient_id");
      if (error) {
        throw new RepositoryError(
          `Supabase select (ingredient_category_placements) feilet: ${error.message}`,
        );
      }
      return (data ?? []) as IngredientCategoryPlacementRow[];
    },

    async setPlacement(ingredientId: string, foodCategoryId: string): Promise<void> {
      const { error } = await client.rpc("set_ingredient_category_placement", {
        p_ingredient_id: ingredientId,
        p_food_category_id: foodCategoryId,
      });
      if (error) {
        throw new RepositoryError(
          `Supabase set_ingredient_category_placement feilet: ${error.message}`,
        );
      }
    },

    async deletePlacement(ingredientId: string): Promise<void> {
      const { error } = await client.rpc("delete_ingredient_category_placement", {
        p_ingredient_id: ingredientId,
      });
      if (error) {
        throw new RepositoryError(
          `Supabase delete_ingredient_category_placement feilet: ${error.message}`,
        );
      }
    },
  };
}
