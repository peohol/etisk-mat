import {
  UserPreferences,
  type IngredientPreferences,
  type PreferenceChangeLog,
  type RecipeFilterPreferences,
} from "@etisk-mat/domain";

/** Rad i `user_preferences`-tabellen (snake_case). Filtre/ingrediens-preferanser lagres som jsonb. */
export interface UserPreferencesRow {
  user_id: string;
  recipe_filters: RecipeFilterPreferences;
  /** Valgene, og `changes`: når hvert av dem sist ble endret. Eldre rader mangler `changes`. */
  ingredient_preferences: IngredientPreferences & { changes?: PreferenceChangeLog };
  pantry_ingredient_ids: string[];
  updated_at: string;
}

/** Lagringsuavhengig port for `user_preferences` (én rad per bruker). */
export interface UserPreferencesRowStore {
  /** Oppretter raden. False hvis brukeren alt har en. */
  insert(row: UserPreferencesRow): Promise<boolean>;
  /** Erstatter raden hvis den fortsatt er fra `expectedUpdatedAt`. False hvis noen kom imellom. */
  replace(row: UserPreferencesRow, expectedUpdatedAt: string): Promise<boolean>;
  selectByUser(userId: string): Promise<UserPreferencesRow | null>;
  deleteByUser(userId: string): Promise<boolean>;
}

/** Mapper validerte UserPreferences til en databaserad. */
export function toUserPreferencesRow(prefs: UserPreferences): UserPreferencesRow {
  return {
    user_id: prefs.userId,
    recipe_filters: prefs.recipeFilters,
    ingredient_preferences: { ...prefs.ingredients, changes: prefs.ingredientChanges },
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
    ingredientChanges: row.ingredient_preferences.changes,
    pantryIngredientIds: row.pantry_ingredient_ids ?? [],
    updatedAt: row.updated_at,
  });
}
