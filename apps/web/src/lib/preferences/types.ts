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
  meals: [],
  minHealth: 0,
  onlySourced: false,
  hidePreliminary: false,
  diets: { vegansk: false, vegetarisk: false, glutenfri: false },
};

export const DEFAULT_PREFERENCES: PersistedPreferences = {
  pantryIngredientIds: [],
  ingredients: { excludedIngredientIds: [], excludedCategories: [], substitutions: [] },
  recipeFilters: DEFAULT_RECIPE_FILTERS,
};
