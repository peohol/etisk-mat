import type { IngredientPreferences, RecipeFilterPreferences } from "@etisk-mat/domain";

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

export const DEFAULT_RECIPE_FILTERS: RecipeFilterPreferences = {
  sort: "relevance",
  sortDir: "desc",
  targetKcal: null,
  applyTargetKcalAsDefault: false,
  meals: [],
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
