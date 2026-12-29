import {
  ALLERGEN_LABELS_NB,
  RECIPE_CATEGORY_DIMENSIONS,
  SCORE_DIMENSION_LABELS_NB,
  type Allergen,
  type RecipeCategories,
} from "@etisk-mat/domain";
import { DEFAULT_FILTERS, DIET_OPTIONS, MIN_SCORE_FILTERS, type Filters } from "@/lib/recipe-list";

/** Alt som avgjør hvilke oppskrifter lista viser, utenom søket. */
export interface FilterState {
  filters: Filters;
  targetKcal: number | null;
  excludedAllergens: Allergen[];
  excludedIngredientIds: string[];
}

export interface ActiveFilter {
  key: string;
  label: string;
  /** Det som endres når filteret tas bort. */
  removal: Partial<FilterState>;
}

const without = <T>(values: readonly T[], removed: T): T[] =>
  values.filter((value) => value !== removed);

/** Filtrene som er på, så de kan vises og tas bort uten å åpne filterpanelet. */
export function activeFilters(
  { filters, targetKcal, excludedAllergens, excludedIngredientIds }: FilterState,
  ingredientNames: ReadonlyMap<string, string>,
): ActiveFilter[] {
  const active: ActiveFilter[] = [];
  const diet = DIET_OPTIONS.find(([option]) => option !== null && option === filters.diet);
  if (diet) {
    active.push({
      key: "diet",
      label: diet[1],
      removal: { filters: { ...filters, diet: DEFAULT_FILTERS.diet } },
    });
  }
  for (const { key, categories } of RECIPE_CATEGORY_DIMENSIONS) {
    const chosen: readonly string[] = filters.categories[key];
    for (const { id, label } of categories.filter((category) => chosen.includes(category.id))) {
      active.push({
        key: `${key}-${id}`,
        label,
        removal: {
          filters: {
            ...filters,
            categories: { ...filters.categories, [key]: without(chosen, id) } as RecipeCategories,
          },
        },
      });
    }
  }
  for (const { key, dimension } of MIN_SCORE_FILTERS) {
    if (filters[key] > 0) {
      active.push({
        key,
        label: `${SCORE_DIMENSION_LABELS_NB[dimension]} minst ${filters[key]}`,
        removal: { filters: { ...filters, [key]: DEFAULT_FILTERS[key] } },
      });
    }
  }
  if (targetKcal !== null) {
    active.push({ key: "kcal", label: `${targetKcal} kcal`, removal: { targetKcal: null } });
  }
  for (const allergen of excludedAllergens) {
    active.push({
      key: `allergen-${allergen}`,
      label: `Uten ${ALLERGEN_LABELS_NB[allergen].toLowerCase()}`,
      removal: { excludedAllergens: without(excludedAllergens, allergen) },
    });
  }
  for (const id of excludedIngredientIds) {
    active.push({
      key: `ingredient-${id}`,
      label: `Uten ${(ingredientNames.get(id) ?? id).toLowerCase()}`,
      removal: { excludedIngredientIds: without(excludedIngredientIds, id) },
    });
  }
  return active;
}
