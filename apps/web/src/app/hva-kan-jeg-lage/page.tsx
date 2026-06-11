import type { Metadata } from "next";
import { PantryMatcher, type PantryIngredient, type PantryRecipe } from "@/components/PantryMatcher";
import { recipeViews } from "@/lib/recipe-data";
import { ingredients } from "@/data/ingredients";
import { loadPreferences } from "@/app/konto/preferences-actions";

export const metadata: Metadata = {
  title: "Hva kan jeg lage? – Etisk mat",
  description: "Velg ingrediensene du har, så foreslår vi oppskrifter rangert etter hvor godt de passer.",
};

// Leser ev. innlogget brukers lagrede pantry – kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

export default async function HvaKanJegLagePage() {
  // Bare ingredienser som faktisk brukes i oppskriftene – det er disse matchingen kan dekke.
  const usedIds = new Set(
    recipeViews.flatMap((recipe) => recipe.ingredients.map((line) => line.ingredientId)),
  );
  const pantryIngredients: PantryIngredient[] = ingredients
    .filter((ingredient) => usedIds.has(ingredient.id))
    .map((ingredient) => ({
      id: ingredient.id,
      name: ingredient.canonicalName,
      category: ingredient.category,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "nb-NO"));

  // Bare oppskrifter der ALLE ingredienser er valgbare i kurven. Det utelater bl.a. den importerte
  // demo-oppskriften (ing-mvt-*), som ellers ville stått fast på 0 % og vist rå id-er som manglende.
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

  // Forhåndsvelg innlogget brukers lagrede «hva har jeg»-utvalg (null om ikke innlogget/konfigurert).
  const preferences = await loadPreferences();
  const initialAvailableIds = preferences?.pantryIngredientIds ?? [];

  return (
    <div className="emd-page">
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">Hva kan jeg lage?</h1>
          <p className="em-muted" style={{ fontSize: 14, marginTop: 6, maxWidth: 620 }}>
            Huk av ingrediensene du har hjemme, så rangerer vi oppskriftene etter hvor godt de
            passer. Du kan også la oss erstatte kjøtt og fisk med vegetariske alternativer du har
            tilgjengelig.
            {initialAvailableIds.length > 0
              ? " Vi har fylt ut det du har lagret på kontoen din."
              : " Logg inn for å lagre utvalget ditt."}
          </p>
        </div>
      </div>
      <PantryMatcher
        ingredients={pantryIngredients}
        recipes={pantryRecipes}
        initialAvailableIds={initialAvailableIds}
        savedPreferences={preferences?.ingredients}
      />
    </div>
  );
}
