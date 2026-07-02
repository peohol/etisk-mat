// Anvender et admin-overlegg (RecipeOverride, ADR 0132/0152) på en rå oppskrift FØR visningen bygges,
// slik at «umiddelbar»-sporet i redigeringsflaten slår ut i ingredienslista, presentasjonen (steg/
// utstyr/detaljer) og de re-beregnede skårene («DB vinner»). Rent og testbart; ingen I/O. Selve
// DB-lesingen ligger i `@/lib/supabase/recipe-override`.

import {
  isGatherStep,
  Recipe,
  type RecipeIngredient,
  type RecipeOverride,
} from "@etisk-mat/domain";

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
 * Returnerer oppskriften med overleggets innhold (erstatt-semantikk). Skår/næring/pris regnes på nytt av
 * `pipelineRecipeView` fra den nye ingredienslista – admin overstyrer aldri skår.
 *
 * Steg: OVERSTYRTE steg (ADR 0152) brukes alltid – de er validert mot overleggets egen ingrediensliste.
 * Da regenereres også den flate fallback-listen (`steps`) fra instruksjonsstegenes tekster, og buntens
 * fase-tekster tømmes, så ingen visningsvei viser utdatert innhold. UTEN steg-overstyring beholdes
 * buntens strukturerte steg KUN når ingrediens-posisjonene er bevart (se over); ellers slippes de, og
 * visningen faller tilbake til de flate stegene (unngår feilpekende steg-refs).
 *
 * Re-validerer mot `Recipe` (overleggets deler er allerede validerte domeneobjekter).
 */
export function applyRecipeOverride(recipe: Recipe, override: RecipeOverride): Recipe {
  const preserves = overridePreservesIngredientPositions(recipe.ingredients, override.ingredients);
  const presentation = override.presentation;
  const overriddenSteps = presentation?.structuredSteps;
  const details = presentation?.details;

  const flatSteps = overriddenSteps
    ?.filter((step) => !isGatherStep(step))
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((step) => step.text);

  return Recipe.parse({
    ...recipe,
    ingredients: override.ingredients,
    ...(overriddenSteps
      ? {
          structuredSteps: overriddenSteps,
          steps: flatSteps && flatSteps.length > 0 ? flatSteps : recipe.steps,
          preparationSteps: [],
          cookingSteps: [],
        }
      : preserves
        ? {}
        : { structuredSteps: undefined }),
    ...(presentation?.equipment !== undefined ? { equipment: presentation.equipment } : {}),
    ...(details?.title !== undefined ? { title: details.title } : {}),
    ...(details?.description !== undefined
      ? { description: details.description === "" ? undefined : details.description }
      : {}),
    ...(details?.servings !== undefined ? { servings: details.servings } : {}),
    // `null` = eksplisitt fjernet tid (Codex P2 på #456): overstyr buntens tid med «ingen».
    ...(details?.totalTimeMinutes !== undefined
      ? { totalTimeMinutes: details.totalTimeMinutes ?? undefined }
      : {}),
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
