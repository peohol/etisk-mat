import type { Metadata } from "next";
import Link from "next/link";
import type { Ingredient } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { loadDbRecipes } from "@/lib/supabase/recipe";
import { loadSubstitutionsForRecipe } from "@/lib/supabase/ingredient-substitution";
import { loadPublishedPipelineData } from "@/data/published-recipes";
import { SubstitutionsAdmin, type AdminRecipe, type CorpusItem } from "./SubstitutionsAdmin";

export const metadata: Metadata = {
  title: "Substitusjoner (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser DB-oppskrifter + substitusjoner per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

// Korpus (Matvaretabellen + pipeline-utkast) for navneoppslag + søk. Fixture-id → ingrediens.
const corpusIngredients: Ingredient[] = [
  ...matvaretabellenImport.ingredients,
  ...loadPublishedPipelineData().ingredientDrafts,
];
const corpusById = new Map<string, Ingredient>(
  corpusIngredients.map((ingredient) => [ingredient.id, ingredient] as const),
);
// Bro fra DB-lagrings-uuid → navn (samme deterministiske mapping som seeden), så en oppskriftslinjes
// ingrediens (lagret som uuid) kan vises med vanlig navn.
const mapId = createFixtureIdToUuidMapper();
const nameByStorageUuid = new Map<string, string>(
  corpusIngredients.map((ingredient) => [mapId(ingredient.id), ingredient.canonicalName] as const),
);

function lineLabel(ingredientId: string): string {
  return nameByStorageUuid.get(ingredientId) ?? ingredientId;
}

function altLabel(ingredientId: string): string {
  return corpusById.get(ingredientId)?.canonicalName ?? ingredientId;
}

// Søkbart korpus for klienten: vanlige navn (dedup på navn for å unngå duplikat-treff), sortert.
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
  const dbRecipes = await loadDbRecipes();
  const recipes: AdminRecipe[] = await Promise.all(
    dbRecipes.map(async (recipe) => {
      const subs = await loadSubstitutionsForRecipe(recipe.id);
      return {
        id: recipe.id,
        title: recipe.title,
        lines: recipe.ingredients.map((line, index) => ({
          position: index,
          name: lineLabel(line.ingredientId),
        })),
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
        <p className="mt-8 text-sm text-gray-500">
          Ingen oppskrifter i databasen (eller Supabase er ikke konfigurert her).
        </p>
      ) : (
        <SubstitutionsAdmin recipes={recipes} corpus={corpus} />
      )}
    </main>
  );
}
