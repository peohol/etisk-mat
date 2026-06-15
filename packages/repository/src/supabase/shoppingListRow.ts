import { ShoppingList, type PlannedRecipe } from "@etisk-mat/domain";

/** Rad i `shopping_lists`-tabellen (snake_case). Planlagte retter/avkryssinger lagres som jsonb. */
export interface ShoppingListRow {
  user_id: string;
  planned_recipes: PlannedRecipe[];
  checked_ingredient_ids: string[];
  updated_at: string;
}

/** Lagringsuavhengig port for `shopping_lists` (én rad per bruker). */
export interface ShoppingListRowStore {
  upsert(row: ShoppingListRow): Promise<void>;
  selectByUser(userId: string): Promise<ShoppingListRow | null>;
  deleteByUser(userId: string): Promise<boolean>;
}

/** Mapper en validert ShoppingList til en databaserad. */
export function toShoppingListRow(list: ShoppingList): ShoppingListRow {
  return {
    user_id: list.userId,
    planned_recipes: list.plannedRecipes,
    checked_ingredient_ids: list.checkedIngredientIds,
    updated_at: list.updatedAt,
  };
}

/** Mapper en databaserad tilbake til en validert ShoppingList. */
export function fromShoppingListRow(row: ShoppingListRow): ShoppingList {
  return ShoppingList.parse({
    userId: row.user_id,
    plannedRecipes: row.planned_recipes ?? [],
    checkedIngredientIds: row.checked_ingredient_ids ?? [],
    updatedAt: row.updated_at,
  });
}
