import type { Metadata } from "next";
import type { Ingredient } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { publishedRecipeViews } from "@/lib/recipe-data";
import { loadSubstitutionsForRecipe } from "@/lib/supabase/ingredient-substitution";
import { loadStaticPipelineData } from "@/data/published-recipes";
import {
  appliedSuggestionKey,
  loadAgentSubstitutionEntries,
  resolveAgentSuggestions,
  type DisplayRecipeLines,
} from "@/data/agent-substitution-suggestions";
import { EmptyState, PageHeader } from "../_components/admin-ui";
import { SubstitutionsAdmin, type AdminRecipe, type CorpusItem } from "./SubstitutionsAdmin";
import { AgentSuggestionsReview } from "./AgentSuggestionsReview";

export const metadata: Metadata = {
  title: "Substitusjoner (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser publiserte oppskrifter + substitusjoner per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

// Korpus (Matvaretabellen + pipeline-utkast) for navneoppslag + søk.
const corpusIngredients: Ingredient[] = [
  ...matvaretabellenImport.ingredients,
  ...loadStaticPipelineData().ingredientDrafts,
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
  // Forslag som ALLEREDE er lagret (samme kjøring + linje) – idempotent på tvers av reloads/økter (Codex P2).
  const appliedKeys = new Set<string>();
  const recipes: AdminRecipe[] = await Promise.all(
    views.map(async (view) => {
      const subs = await loadSubstitutionsForRecipe(mapRecipeId(view.id));
      for (const sub of subs) {
        if (sub.provenanceRunId !== undefined) {
          appliedKeys.add(
            appliedSuggestionKey(view.id, sub.recipeIngredientPosition, sub.provenanceRunId),
          );
        }
      }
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

  // KI-forslag (ADR 0124/0140): løs de innebakte agent-forslagene mot de VISTE oppskriftene
  // (linjenavn) + korpuset (alternativ-navn), så admin kan godkjenne dem på riktig linje.
  const displayRecipesById = new Map<string, DisplayRecipeLines>(
    recipes.map((recipe) => [recipe.id, { lineNames: recipe.lines.map((line) => line.name) }]),
  );
  const ingredientNameById = new Map<string, string>(
    corpusIngredients.map((ingredient) => [ingredient.id, ingredient.canonicalName]),
  );
  const agentSuggestions = resolveAgentSuggestions(
    loadAgentSubstitutionEntries(),
    displayRecipesById,
    ingredientNameById,
    appliedKeys,
  );

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <PageHeader
        title="Substitusjoner"
        lede="Velg en ingrediens i en oppskrift og legg til hva den kan byttes ut med. Søk på vanlig ingrediensnavn, og legg til ett alternativ om gangen. Alternativene vises for brukerne på oppskriftssiden og i matlagingsmodus."
      />

      {recipes.length === 0 ? (
        <div className="mt-8">
          <EmptyState>Ingen oppskrifter å vise.</EmptyState>
        </div>
      ) : (
        <SubstitutionsAdmin recipes={recipes} corpus={corpus} />
      )}

      {agentSuggestions.length > 0 ? (
        <AgentSuggestionsReview suggestions={agentSuggestions} />
      ) : null}
    </main>
  );
}
