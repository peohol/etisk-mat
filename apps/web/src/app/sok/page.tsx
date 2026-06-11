import type { Metadata } from "next";
import { SearchResults } from "@/components/SearchResults";
import { ingredientSearchItems, recipeListItems } from "@/lib/search-data";

export const metadata: Metadata = {
  title: "Søk – Etisk mat",
  description: "Søk i både oppskrifter og ingredienser.",
};

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  return (
    <SearchResults
      recipes={recipeListItems}
      ingredients={ingredientSearchItems}
      initialQuery={q ?? ""}
    />
  );
}
