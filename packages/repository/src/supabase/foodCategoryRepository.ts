import type { FoodCategory, IngredientCategoryPlacement } from "@etisk-mat/domain";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  fromFoodCategoryRow,
  fromIngredientCategoryPlacementRow,
  type FoodCategoryRowStore,
} from "./foodCategoryRow";
import { createSupabaseFoodCategoryStore } from "./foodCategoryStore";

/**
 * Repository for admin-redigerbare matvarekategorier (`food_categories`) og eksplisitte
 * ingrediens→kategori-plasseringer (`ingredient_category_placements`). Ett aggregat: kategoriene og
 * plasseringene endres sammen (sletting av en kategori flytter plasseringene til «Annet», håndhevet i
 * DB-en). Rene lese-/skrive-metoder; validering av utdata skjer via domeneskjemaene i mapperne.
 */
export class SupabaseFoodCategoryRepository {
  private readonly store: FoodCategoryRowStore;

  constructor(store: FoodCategoryRowStore) {
    this.store = store;
  }

  static fromSupabaseClient(client: SupabaseClient): SupabaseFoodCategoryRepository {
    return new SupabaseFoodCategoryRepository(createSupabaseFoodCategoryStore(client));
  }

  /** Alle kategorier, i sorteringsrekkefølge. */
  async listCategories(): Promise<FoodCategory[]> {
    const rows = await this.store.selectAllCategories();
    return rows.map(fromFoodCategoryRow);
  }

  /** Oppretter en ny kategori nederst; returnerer den validerte, nye kategorien. */
  async createCategory(name: string): Promise<FoodCategory> {
    return fromFoodCategoryRow(await this.store.createCategory(name));
  }

  async renameCategory(id: string, name: string): Promise<void> {
    await this.store.renameCategory(id, name);
  }

  async reorderCategories(ids: string[]): Promise<void> {
    await this.store.reorderCategories(ids);
  }

  async setAgentInstructions(id: string, instructions: string | null): Promise<void> {
    await this.store.setAgentInstructions(id, instructions);
  }

  async deleteCategory(id: string): Promise<void> {
    await this.store.deleteCategory(id);
  }

  /** Alle eksplisitte plasseringer, ordnet etter ingrediens-id. */
  async listPlacements(): Promise<IngredientCategoryPlacement[]> {
    const rows = await this.store.selectAllPlacements();
    return rows.map(fromIngredientCategoryPlacementRow);
  }

  async setPlacement(ingredientId: string, foodCategoryId: string): Promise<void> {
    await this.store.setPlacement(ingredientId, foodCategoryId);
  }

  async deletePlacement(ingredientId: string): Promise<void> {
    await this.store.deletePlacement(ingredientId);
  }
}
