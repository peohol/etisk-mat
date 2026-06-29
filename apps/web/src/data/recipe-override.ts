// Anvender et admin-overlegg (RecipeOverride, ADR 0132) på en rå oppskrift FØR visningen bygges, slik at
// «umiddelbar»-sporet i redigeringsflaten slår ut i ingredienslista + de re-beregnede skårene («DB
// vinner»). Rent og testbart; ingen I/O. Selve DB-lesingen ligger i `@/lib/supabase/recipe-override`.

import { Recipe, type RecipeIngredient, type RecipeOverride } from "@etisk-mat/domain";

/**
 * Bevarer overlegget ingrediens-POSISJONENE? De strukturerte stegene (ADR 0104) refererer ingredienser
 * per posisjon, så et overlegg som FJERNER eller omrokerer linjer ville gjort de posisjonsbaserte
 * `ingredientRefs` ugyldige. Mengde-/enhetsendringer (samme `ingredientId` per posisjon) og rene TILLEGG
 * på slutten bevarer posisjonene; alt annet gjør det ikke. Ren funksjon (array-basert).
 */
export function overridePreservesIngredientPositions(
  original: readonly RecipeIngredient[],
  override: readonly RecipeIngredient[],
): boolean {
  if (override.length < original.length) return false;
  return original.every((line, i) => override[i]?.ingredientId === line.ingredientId);
}

/**
 * Returnerer oppskriften med overleggets ingrediensliste (erstatt-semantikk). Skår/næring/pris regnes på
 * nytt av `pipelineRecipeView` fra den nye lista – admin overstyrer aldri skår. Strukturerte steg beholdes
 * KUN når posisjonene er bevart (se over); ellers slippes de, og visningen faller tilbake til de flate
 * stegene (unngår feilpekende steg-refs). Re-validerer mot `Recipe` (overleggets linjer er allerede
 * validerte `RecipeIngredient`).
 */
export function applyRecipeOverride(recipe: Recipe, override: RecipeOverride): Recipe {
  const preserves = overridePreservesIngredientPositions(recipe.ingredients, override.ingredients);
  return Recipe.parse({
    ...recipe,
    ingredients: override.ingredients,
    ...(preserves ? {} : { structuredSteps: undefined }),
  });
}

/** Anvender overlegget for oppskriften hvis det finnes, ellers returnerer den uendret. Ren funksjon. */
export function applyRecipeOverrideIfAny(
  recipe: Recipe,
  overridesByRecipeId: ReadonlyMap<string, RecipeOverride>,
): Recipe {
  const override = overridesByRecipeId.get(recipe.id);
  return override ? applyRecipeOverride(recipe, override) : recipe;
}
