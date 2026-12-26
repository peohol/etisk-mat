import type { Metadata } from "next";
import { Icon } from "@etisk-mat/ui";
import {
  PantryMatcher,
  type PantryIngredient,
  type PantryRecipe,
} from "@/components/PantryMatcher";
import { loadVisibleRecipeViews } from "@/lib/recipe-visibility";
import { loadIngredientSearchItems, recipeAllergens } from "@/lib/search-data";
import { loadPublishedIngredients } from "@/data/published-ingredients";
import { loadAllEntityImages, resolveEntityImageUrl } from "@/lib/supabase/entity-image";
import { loadPreferences } from "@/app/konto/preferences-actions";
import { loadPlannedRecipeIds } from "@/lib/shopping-list/shopping-list";
import type { PersistedPreferences } from "@/lib/preferences/types";

export const metadata: Metadata = {
  title: "Hva kan jeg lage? – Etisk mat",
  description:
    "Velg ingrediensene du har, så foreslår vi oppskrifter rangert etter hvor godt de passer.",
};

// Leser ev. innlogget brukers lagrede preferanser – kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

export default async function HvaKanJegLagePage() {
  // Kurvens ingredienser = ingrediens-katalogen, dvs. ingrediensene i de publiserte oppskriftene
  // (delt kilde med "Ingredienser"-modulen). Slik viser de to modulene alltid nøyaktig samme sett,
  // og kurven får samme kategori som ingrediensvisningen ellers (for gruppering i UI-et).
  const pantryIngredients: PantryIngredient[] = (await loadPublishedIngredients()).map(
    (ingredient) => ({
      id: ingredient.id,
      name: ingredient.canonicalName,
      category: ingredient.category,
    }),
  );

  // Bare oppskrifter der ALLE ingredienser er valgbare i kurven. Inkluderer admin-godkjente
  // (ADR 0082), men ikke skjulte/slettede (ADR 0085).
  const selectableIds = new Set(pantryIngredients.map((ingredient) => ingredient.id));
  const images = await loadAllEntityImages();
  const pantryRecipes: PantryRecipe[] = (await loadVisibleRecipeViews())
    .filter((recipe) => recipe.ingredients.every((line) => selectableIds.has(line.ingredientId)))
    .map((recipe) => ({
      id: recipe.id,
      title: recipe.title,
      slug: recipe.slug,
      allergens: recipeAllergens(recipe),
      ingredients: recipe.ingredients.map((line) => ({
        ingredientId: line.ingredientId,
        optional: line.optional,
      })),
      imageUrl: resolveEntityImageUrl(images, "recipe", recipe.id) ?? undefined,
    }));

  // Innlogget brukers serverlagrede preferanser (null hvis ikke innlogget → klienten bruker localStorage).
  const userPrefs = await loadPreferences();
  const isLoggedIn = userPrefs !== null;
  const serverInitial: PersistedPreferences | null = userPrefs
    ? {
        pantryIngredientIds: userPrefs.pantryIngredientIds,
        ingredients: userPrefs.ingredients,
        recipeFilters: userPrefs.recipeFilters,
      }
    : null;
  // Rettene som allerede ligger i handlelista (kun innlogget) – for «I handlelista»-tilstand på kortene.
  const plannedRecipeIds = isLoggedIn ? [...(await loadPlannedRecipeIds())] : [];

  return (
    <div className="emd-page">
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">
            <Icon name="search" size={26} />
            Hva kan jeg lage?
          </h1>
          <p className="em-muted" style={{ fontSize: 14, marginTop: 6, maxWidth: 620 }}>
            Huk av ingrediensene du har hjemme, så rangerer vi oppskriftene etter hvor godt de
            passer. Du kan også la oss erstatte kjøtt og fisk med vegetariske alternativer du har
            tilgjengelig. Utvalget huskes automatisk
            {isLoggedIn ? " på kontoen din (følger deg på alle enheter)" : " i denne nettleseren"}.
            {isLoggedIn
              ? " Trykk «Legg til i handleliste» på en rett for å samle det du mangler på" +
                " Handleliste-siden."
              : " Logg inn for å legge retter i handlelista di."}
          </p>
        </div>
      </div>
      <PantryMatcher
        ingredients={pantryIngredients}
        recipes={pantryRecipes}
        isLoggedIn={isLoggedIn}
        serverInitial={serverInitial}
        plannedRecipeIds={plannedRecipeIds}
        searchIngredients={await loadIngredientSearchItems("published")}
      />
    </div>
  );
}
