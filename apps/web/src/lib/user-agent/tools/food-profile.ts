import { z } from "zod";
import {
  ALLERGEN_LABELS_NB,
  INGREDIENT_CATEGORY_LABELS_NB,
  savedCategoryChoices,
} from "@etisk-mat/domain";
import { defaultTargetKcal } from "@/lib/personal-portion";
import { minimumScores } from "@/lib/recipe-list";
import { ingredientName, type MenuData } from "../menu-data";
import { menuTool } from "../tool";

const orList = new Intl.ListFormat("nb", { type: "disjunction" });

/** De faste filtrene som er satt. Standardvalgene tas ikke med. */
function standardFilters({ recipeFilters }: MenuData) {
  const chosen = Object.entries({
    ...savedCategoryChoices(recipeFilters),
    diet: recipeFilters.diet,
    ...minimumScores(recipeFilters),
  }).filter(([, value]) => (Array.isArray(value) ? value.length > 0 : Boolean(value)));
  return Object.fromEntries(chosen);
}

export const foodProfileTool = menuTool({
  name: "get_my_food_profile",
  title: "Hent matprofilen min",
  description:
    "Det brukeren har lagret: hva hen unngår, bytteregler, faste filtre og varer hjemme. Kall denne først.",
  input: z.object({}).strict(),
  run(data) {
    const { preferences } = data;
    const nameOf = (id: string) => ingredientName(data, id);
    return {
      ...(data.hasSavedPreferences ? {} : { note: "Brukeren har ikke lagret noen valg ennå." }),
      // Søket skjuler retter med dette, og check_menu kontrollerer det som krav.
      avoid: {
        allergens: preferences.excludedAllergens.map((id) => ({
          id,
          name: ALLERGEN_LABELS_NB[id],
        })),
        ingredients: preferences.excludedIngredientIds.map((id) => ({ id, name: nameOf(id) })),
      },
      // Settes når brukeren vil bytte ut hele varegrupper. Regnes som et ønske.
      preferWithout: preferences.excludedCategories.map((id) => ({
        id,
        name: INGREDIENT_CATEGORY_LABELS_NB[id],
      })),
      substitutions: preferences.substitutions.map(
        ({ fromCategory, fromIngredientId, toIngredientIds }) =>
          `${fromCategory ? INGREDIENT_CATEGORY_LABELS_NB[fromCategory] : nameOf(fromIngredientId ?? "")} kan byttes med ${orList.format(toIngredientIds.map(nameOf))}`,
      ),
      usualFilters: standardFilters(data),
      ...(data.recipeFilters.targetKcal
        ? {
            portionSize: {
              targetKcalPerMeal: data.recipeFilters.targetKcal,
              note: defaultTargetKcal(data.recipeFilters)
                ? "Hvor mye brukeren vil ha i et helt måltid, med tilbehør. Porsjonene, prisene og mengdene fra de andre verktøyene er alt tilpasset målet."
                : "Hvor mye brukeren vil ha i et helt måltid, med tilbehør. Brukeren har ikke valgt å bruke målet i alle oppskrifter, så porsjonene er ikke tilpasset. Sammenlign med energyPerServing.",
            },
          }
        : {}),
      atHome: {
        items: [...data.pantry].map((id) => ({ id, name: nameOf(id) })),
        note: "Vi vet ikke hvor mye brukeren har, eller når det går ut.",
      },
    };
  },
});
