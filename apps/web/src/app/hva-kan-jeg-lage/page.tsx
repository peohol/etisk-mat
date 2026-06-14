import type { Metadata } from "next";
import { PantryMatcher, type PantryIngredient, type PantryRecipe } from "@/components/PantryMatcher";
import { recipeViews } from "@/lib/recipe-data";
import { loadPreferences } from "@/app/konto/preferences-actions";
import type { PersistedPreferences } from "@/lib/preferences/types";

export const metadata: Metadata = {
  title: "Hva kan jeg lage? – Etisk mat",
  description: "Velg ingrediensene du har, så foreslår vi oppskrifter rangert etter hvor godt de passer.",
};

// Leser ev. innlogget brukers lagrede preferanser – kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

export default async function HvaKanJegLagePage() {
  // Ingrediensene som faktisk brukes i (de publiserte) oppskriftene – bygget fra oppskriftenes egne
  // ingrediens-visninger (Matvaretabellen-ids/-navn), så kurven og oppskriftene deler samme korpus
  // (Codex P2, PR #165). Distinkt på id, første-forekomst-navn/-kategori.
  const pantryById = new Map<string, PantryIngredient>();
  for (const recipe of recipeViews) {
    for (const line of recipe.ingredients) {
      if (!pantryById.has(line.ingredientId)) {
        pantryById.set(line.ingredientId, {
          id: line.ingredientId,
          name: line.name,
          category: line.category,
        });
      }
    }
  }
  const pantryIngredients: PantryIngredient[] = [...pantryById.values()].sort((a, b) =>
    a.name.localeCompare(b.name, "nb"),
  );

  // Bare oppskrifter der ALLE ingredienser er valgbare i kurven.
  const selectableIds = new Set(pantryIngredients.map((ingredient) => ingredient.id));
  const pantryRecipes: PantryRecipe[] = recipeViews
    .filter((recipe) => recipe.ingredients.every((line) => selectableIds.has(line.ingredientId)))
    .map((recipe) => ({
      id: recipe.id,
      title: recipe.title,
      slug: recipe.slug,
      ingredients: recipe.ingredients.map((line) => ({
        ingredientId: line.ingredientId,
        optional: line.optional,
      })),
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

  return (
    <div className="emd-page">
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">Hva kan jeg lage?</h1>
          <p className="em-muted" style={{ fontSize: 14, marginTop: 6, maxWidth: 620 }}>
            Huk av ingrediensene du har hjemme, så rangerer vi oppskriftene etter hvor godt de
            passer. Du kan også la oss erstatte kjøtt og fisk med vegetariske alternativer du har
            tilgjengelig. Utvalget huskes automatisk
            {isLoggedIn ? " på kontoen din (følger deg på alle enheter)" : " i denne nettleseren"}.
          </p>
        </div>
      </div>
      <PantryMatcher
        ingredients={pantryIngredients}
        recipes={pantryRecipes}
        isLoggedIn={isLoggedIn}
        serverInitial={serverInitial}
      />
    </div>
  );
}
