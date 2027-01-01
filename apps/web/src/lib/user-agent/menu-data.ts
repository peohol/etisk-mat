import {
  EMPTY_INGREDIENT_PREFERENCES,
  type IngredientCategory,
  type IngredientPreferences,
  type RecipeFilterPreferences,
  type UserPreferences,
} from "@etisk-mat/domain";
import { DEFAULT_RECIPE_FILTERS } from "@/lib/preferences/types";
import { defaultTargetKcal, recipeScale } from "@/lib/personal-portion";
import type { PlannedSides } from "@/lib/meal-calendar/sides";
import type { RecipeView } from "@/lib/recipe-data";
import type { RecipeListItem } from "@/lib/recipe-list";
import { toRecipeListItem } from "@/lib/search-data";

/** En vare brukeren kan nevne. */
export interface KnownIngredient {
  id: string;
  name: string;
  category: IngredientCategory;
  aliases: readonly string[];
}

/** Oppskriftene, varene og brukerens egne valg, for ett kall. Uten bruker-id og e-post. */
export interface MenuData {
  recipes: readonly { view: RecipeView; item: RecipeListItem }[];
  recipeById: ReadonlyMap<string, RecipeView>;
  ingredientById: ReadonlyMap<string, KnownIngredient>;
  /** Har brukeren lagret noe? Hvis ikke, er valgene under standardvalgene. */
  hasSavedPreferences: boolean;
  preferences: IngredientPreferences;
  recipeFilters: RecipeFilterPreferences;
  pantry: ReadonlySet<string>;
  /** Tilbehøret til rettene, uten det brukeren unngår. */
  loadSides(): Promise<PlannedSides>;
}

export function createMenuData({
  recipes,
  ingredients,
  saved,
  sidesFor,
}: {
  recipes: readonly RecipeView[];
  ingredients: readonly KnownIngredient[];
  saved: Pick<UserPreferences, "ingredients" | "recipeFilters" | "pantryIngredientIds"> | null;
  sidesFor(profile: Pick<UserPreferences, "ingredients" | "recipeFilters">): Promise<PlannedSides>;
}): MenuData {
  const ingredientById = new Map(ingredients.map((ingredient) => [ingredient.id, ingredient]));
  for (const { allIngredients } of recipes) {
    for (const ingredient of allIngredients) {
      if (!ingredientById.has(ingredient.id)) {
        ingredientById.set(ingredient.id, { ...ingredient, aliases: [] });
      }
    }
  }
  const preferences = saved?.ingredients ?? EMPTY_INGREDIENT_PREFERENCES;
  const recipeFilters = saved?.recipeFilters ?? DEFAULT_RECIPE_FILTERS;
  return {
    recipes: recipes.map((view) => ({ view, item: toRecipeListItem(view) })),
    recipeById: new Map(recipes.map((view) => [view.id, view])),
    ingredientById,
    hasSavedPreferences: saved !== null,
    preferences,
    recipeFilters,
    pantry: new Set(saved?.pantryIngredientIds),
    loadSides: () => sidesFor({ ingredients: preferences, recipeFilters }),
  };
}

/** Matprofilen slik kalenderen og menyforslagene tar imot den. */
export const profileOf = ({
  preferences,
  recipeFilters,
  pantry,
}: MenuData): Pick<UserPreferences, "ingredients" | "recipeFilters" | "pantryIngredientIds"> => ({
  ingredients: preferences,
  recipeFilters,
  pantryIngredientIds: [...pantry],
});

/** Hvor mye mat `servings` porsjoner er, delt på oppskriftens egen mengde, med brukerens faste kcal-mål. */
export const scaleFor = (
  { recipeFilters }: MenuData,
  view: RecipeView,
  servings: number = view.servings,
): number => recipeScale(view, servings, defaultTargetKcal(recipeFilters));

/** Navnet på en vare. Et lagret valg kan gjelde en vare som siden er tatt ut. */
export const ingredientName = (data: MenuData, id: string): string =>
  data.ingredientById.get(id)?.name ?? "en vare vi ikke lenger har";
