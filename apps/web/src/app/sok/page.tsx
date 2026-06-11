import type { Metadata } from "next";
import { SearchResults } from "@/components/SearchResults";
import {
  ingredientSearchItems,
  recipeListItems,
  toIngredientSearchItem,
} from "@/lib/search-data";
import { getLiveIngredients } from "@/data/live-ingredients";

export const metadata: Metadata = {
  title: "Søk – Etisk mat",
  description: "Søk i både oppskrifter og ingredienser.",
};

// Leser databaseingredienser per forespørsel – kan ikke prerendres statisk.
export const dynamic = "force-dynamic";

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;

  // Kildebelagte ingredienser fra databasen skal også være søkbare (som på Ingredienser-fanen).
  // Statiske ingredienser vinner ved slug-kollisjon, slik ingrediens-detaljsiden også gjør.
  const live = await getLiveIngredients();
  const staticSlugs = new Set(ingredientSearchItems.map((item) => item.slug));
  const liveItems =
    live.status === "ok"
      ? live.items
          .map(({ ingredient }) => toIngredientSearchItem(ingredient))
          .filter((item) => !staticSlugs.has(item.slug))
      : [];

  return (
    <SearchResults
      recipes={recipeListItems}
      ingredients={[...ingredientSearchItems, ...liveItems]}
      initialQuery={q ?? ""}
    />
  );
}
