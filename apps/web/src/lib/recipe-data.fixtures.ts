// Node-only test-fixtur for de synkrone oppskrifts-visningsmodellene (ADR 0143).
//
// Etter at oppskrifts-bundlet er pensjonert leser de brukerrettede stiene oppskrifter LIVE fra DB
// (`publishedRecipeViews`). De synkrone `recipeViews`/`recipeViewBySlug` brukes nå KUN av tester som
// slår opp eksakte skår/nærings-tall mot det publiserte korpuset; de bygges fra den Node-only
// filsystem-fallbacken (`loadFallbackRecipes`, `data/pipeline/`). Denne modulen importeres derfor bare
// fra testfiler – aldri fra produksjons-kode – så filsystem-lesingen ikke trigges ved prod-modul-init.

import { Recipe } from "@etisk-mat/domain";
import { loadFallbackRecipes } from "@/data/pipeline-corpus";
import { pipelineRecipeView, type RecipeView } from "@/lib/recipe-data";
import lasagne from "./__fixtures__/lasagne.json";

// Oppskrift-oppslag for underoppskrift-utflating (ADR 0120): bygges fra fixturets eget sett, så
// visningene er identiske med de tidligere bundle-baserte (ingen publisert oppskrift bruker `subRecipeId`).
const fixtureRecipesById = new Map<string, Recipe>(
  loadFallbackRecipes().map((recipe) => [recipe.id, recipe]),
);

/** Visningsmodeller for hele det publiserte korpuset (test-fixtur, seed-datalån). */
export const recipeViews: RecipeView[] = loadFallbackRecipes().map((recipe) =>
  pipelineRecipeView(recipe, undefined, fixtureRecipesById),
);

export function recipeViewBySlug(slug: string): RecipeView | undefined {
  return recipeViews.find((view) => view.slug === slug);
}

/**
 * Lasagnen slik den var publisert 29.12.2026, med 70 g miso og parmesan. Fast, fordi agentene endrer
 * oppskriftene i køen, og det skal ikke gjøre testene av visningen røde (#978).
 */
export const lasagneView: RecipeView = pipelineRecipeView(Recipe.parse(lasagne));
