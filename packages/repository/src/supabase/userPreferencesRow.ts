import {
  UserPreferences,
  type IngredientPreferences,
  type RecipeFilterPreferences,
} from "@etisk-mat/domain";

/** Rad i `user_preferences`-tabellen (snake_case). Filtre/ingrediens-preferanser lagres som jsonb. */
export interface UserPreferencesRow {
  user_id: string;
  recipe_filters: RecipeFilterPreferences;
  ingredient_preferences: IngredientPreferences;
  pantry_ingredient_ids: string[];
  updated_at: string;
}

/** Lagringsuavhengig port for `user_preferences` (én rad per bruker). */
export interface UserPreferencesRowStore {
  upsert(row: UserPreferencesRow): Promise<void>;
  selectByUser(userId: string): Promise<UserPreferencesRow | null>;
  deleteByUser(userId: string): Promise<boolean>;
}

/** Mapper validerte UserPreferences til en databaserad. */
export function toUserPreferencesRow(prefs: UserPreferences): UserPreferencesRow {
  return {
    user_id: prefs.userId,
    recipe_filters: prefs.recipeFilters,
    ingredient_preferences: prefs.ingredients,
    pantry_ingredient_ids: prefs.pantryIngredientIds,
    updated_at: prefs.updatedAt,
  };
}

/** Mapper en databaserad tilbake til validerte UserPreferences. */
export function fromUserPreferencesRow(row: UserPreferencesRow): UserPreferences {
  return UserPreferences.parse({
    userId: row.user_id,
    recipeFilters: row.recipe_filters,
    ingredients: row.ingredient_preferences,
    pantryIngredientIds: row.pantry_ingredient_ids ?? [],
    updatedAt: row.updated_at,
  });
}
