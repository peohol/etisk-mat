import type {
  IngredientPreferences,
  PreferenceChangeLog,
  RecipeFilterPreferences,
  UserPreferences,
} from "@etisk-mat/domain";

/**
 * Klient-side preferanser som huskes automatisk: lagret «hva har jeg»-utvalg, ingrediens-preferanser
 * (utelat/erstatt) og standard oppskriftsfiltre. Synkes til innlogget bruker (Supabase, på tvers av
 * enheter) eller til localStorage når man ikke er innlogget.
 */
export interface PersistedPreferences {
  pantryIngredientIds: string[];
  ingredients: IngredientPreferences;
  recipeFilters: RecipeFilterPreferences;
}

/** Det kontoen hadde lagret da siden ble laget, og når det ble lagret (`savedAt`, tjenerens klokke). */
export interface ServerPreferences extends PersistedPreferences {
  userId: string;
  savedAt: string;
  ingredientChanges: PreferenceChangeLog;
}

/** Oversetter kontoens lagrede preferanser til det klient-komponentene trenger (null = utlogget). */
export function toServerPreferences(saved: UserPreferences | null): ServerPreferences | null {
  if (!saved) return null;
  return {
    userId: saved.userId,
    savedAt: saved.updatedAt,
    ingredientChanges: saved.ingredientChanges,
    pantryIngredientIds: saved.pantryIngredientIds,
    ingredients: saved.ingredients,
    recipeFilters: saved.recipeFilters,
  };
}

export const DEFAULT_RECIPE_FILTERS: RecipeFilterPreferences = {
  sort: "relevance",
  sortDir: "desc",
  targetKcal: null,
  applyTargetKcalAsDefault: false,
  meals: [],
  servingRoles: [],
  dishTypes: [],
  minHealth: 0,
  minEnvironment: 0,
  minEthics: 0,
  diets: { vegansk: false, vegetarisk: false, glutenfri: false },
};

export const DEFAULT_PREFERENCES: PersistedPreferences = {
  pantryIngredientIds: [],
  ingredients: {
    excludedIngredientIds: [],
    excludedCategories: [],
    excludedAllergens: [],
    substitutions: [],
  },
  recipeFilters: DEFAULT_RECIPE_FILTERS,
};
