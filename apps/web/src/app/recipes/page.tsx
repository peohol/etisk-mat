import type { Metadata } from "next";
import { RecipesList } from "@/components/RecipesList";
import type { Filters } from "@/components/RecipesList";
import { recipeListItems } from "@/lib/search-data";
import { loadPreferences } from "@/app/konto/preferences-actions";

export const metadata: Metadata = {
  title: "Oppskrifter – Etisk mat",
};

// Leser ev. innlogget brukers lagrede filtre – kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

export default async function RecipesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  // Innlogget brukers lagrede standardfiltre (null om ikke innlogget/konfigurert).
  const preferences = await loadPreferences();
  const saved = preferences?.recipeFilters;
  const initialFilters: Partial<Filters> | undefined = saved
    ? {
        sort: saved.sort,
        meals: saved.meals,
        minHealth: saved.minHealth,
        onlySourced: saved.onlySourced,
        hidePreliminary: saved.hidePreliminary,
      }
    : undefined;
  return <RecipesList items={recipeListItems} initialQuery={q ?? ""} initialFilters={initialFilters} />;
}
