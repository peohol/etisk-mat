import { z } from "zod";
import {
  ALLERGEN_LABELS_NB,
  Allergen,
  INGREDIENT_CATEGORY_LABELS_NB,
  IngredientCategory,
  RECIPE_CATEGORY_DIMENSIONS,
  type RecipeCategoryId,
} from "@etisk-mat/domain";
import { DEFAULT_FILTERS, filterRecipes } from "@/lib/recipe-list";
import { menuTool } from "../tool";
import { SORTS } from "./search-recipes";

const labels = <T extends string>(ids: readonly T[], labelOf: Record<T, string>) =>
  Object.fromEntries(ids.map((id) => [id, labelOf[id]]));

export const filtersTool = menuTool({
  name: "get_filters",
  title: "Se filtrene",
  description:
    "Filtrene som finnes nå, med antall oppskrifter, og hva Etisk mat ikke har data om. Bruk id-ene i search_recipes og check_menu.",
  input: z.object({}).strict(),
  run({ recipes }) {
    const { counts } = filterRecipes(
      recipes.map(({ item }) => item),
      {
        query: "",
        filters: DEFAULT_FILTERS,
        exclusion: { excludedAllergens: [], excludedIngredientIds: [] },
        showExcluded: true,
      },
    );
    return {
      recipeCount: recipes.length,
      categories: Object.fromEntries(
        RECIPE_CATEGORY_DIMENSIONS.map(({ key, categories }) => [
          key,
          Object.fromEntries(
            categories.map(({ id, label }) => [
              id,
              `${label} (${counts[key][id as RecipeCategoryId] ?? 0})`,
            ]),
          ),
        ]),
      ),
      allergens: labels(Allergen.options, ALLERGEN_LABELS_NB),
      ingredientCategories: labels(IngredientCategory.options, INGREDIENT_CATEGORY_LABELS_NB),
      sort: Object.fromEntries(SORTS),
      noDataAbout: [
        "aktiv tid (bare samlet tid)",
        "holdbarhet",
        "pakningsstørrelser og svinn",
        "hvor mye brukeren har hjemme",
        "spor av allergener",
        "hva slags kjøkken en rett kommer fra, og hva barn liker",
      ],
    };
  },
});
