import type { Metadata } from "next";
import Link from "next/link";
import type { Ingredient } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { publishedRecipeViews } from "@/lib/recipe-data";
import { loadSubstitutionsForRecipe } from "@/lib/supabase/ingredient-substitution";
import { loadPublishedPipelineData } from "@/data/published-recipes";
import { SubstitutionsAdmin, type AdminRecipe, type CorpusItem } from "./SubstitutionsAdmin";

export const metadata: Metadata = {
  title: "Substitusjoner (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser publiserte oppskrifter + substitusjoner per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

// Korpus (Matvaretabellen + pipeline-utkast) for navneoppslag + søk.
const corpusIngredients: Ingredient[] = [
  ...matvaretabellenImport.ingredients,
  ...loadPublishedPipelineData().ingredientDrafts,
];
const corpusById = new Map<string, Ingredient>(
  corpusIngredients.map((ingredient) => [ingredient.id, ingredient] as const),
);

function altLabel(ingredientId: string): string {
  return corpusById.get(ingredientId)?.canonicalName ?? ingredientId;
}

// Samme deterministiske fixture→uuid-bro som lesingen i visningen (live-substitutions/live-ratings),
// så admin leser/skriver substitusjoner på SAMME nøkkel som appen viser.
const mapRecipeId = createFixtureIdToUuidMapper();

// Søkbart korpus for klienten: vanlige navn (dedup på navn), sortert.
const corpus: CorpusItem[] = (() => {
  const byName = new Map<string, CorpusItem>();
  for (const ingredient of corpusIngredients) {
    if (!byName.has(ingredient.canonicalName)) {
      byName.set(ingredient.canonicalName, { id: ingredient.id, name: ingredient.canonicalName });
    }
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, "nb"));
})();

export default async function AdminSubstitutionsPage() {
  // De FAKTISK viste oppskriftene (samme kilde som oppskriftssiden), så admin ser alle ingrediensene
  // med vanlige navn og riktige linjeposisjoner.
  const views = await publishedRecipeViews();
  const recipes: AdminRecipe[] = await Promise.all(
    views.map(async (view) => {
      const subs = await loadSubstitutionsForRecipe(mapRecipeId(view.id));
      return {
        id: view.id,
        title: view.title,
        lines: view.ingredients.map((line, index) => ({ position: index, name: line.name })),
        substitutions: subs.map((sub) => ({
          id: sub.id,
          position: sub.recipeIngredientPosition,
          alternatives: sub.alternatives.map((alt) => altLabel(alt.ingredientId)),
          ...(sub.rationale !== undefined ? { rationale: sub.rationale } : {}),
        })),
      };
    }),
  );

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <p className="text-sm text-gray-500">
        <Link href="/admin" className="hover:underline">
          ← Admin
        </Link>
      </p>
      <h1 className="mt-2 text-2xl font-semibold text-gray-900">Substitusjoner</h1>
      <p className="mt-2 text-sm text-gray-600">
        Velg en ingrediens i en oppskrift og legg til hva den kan byttes ut med. Søk på vanlig
        ingrediensnavn, og legg til ett alternativ om gangen. Alternativene vises for brukerne på
        oppskriftssiden og i matlagingsmodus.
      </p>

      {recipes.length === 0 ? (
        <p className="mt-8 text-sm text-gray-500">Ingen oppskrifter å vise.</p>
      ) : (
        <SubstitutionsAdmin recipes={recipes} corpus={corpus} />
      )}
    </main>
  );
}
