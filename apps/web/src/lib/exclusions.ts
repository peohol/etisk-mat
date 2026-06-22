import type { Allergen } from "@etisk-mat/domain";

/* Ren, rammeverk-uavhengig logikk for å skjule retter brukeren har valgt bort – enten fordi de
   inneholder et valgt allergen, eller en bestemt ingrediens brukeren har lagt til i «unngå»-lista.
   Holdes adskilt fra React slik at den kan enhetstestes og deles av oppskriftslisten og søket. */

export interface ExcludableRecipe {
  /** Allergenene retten inneholder (union av ingrediensenes allergener). */
  allergens: Allergen[];
  /** Distinkte ingrediens-id-er i retten. */
  ingredientIds: string[];
}

export interface ExclusionPrefs {
  excludedAllergens: readonly Allergen[];
  excludedIngredientIds: readonly string[];
}

/** Allergenene + ingrediensene i retten som treffer en av brukerens utelatelser. */
export function recipeExclusionHits(
  recipe: ExcludableRecipe,
  prefs: ExclusionPrefs,
): { allergens: Allergen[]; ingredientIds: string[] } {
  const allergenSet = new Set(prefs.excludedAllergens);
  const ingredientSet = new Set(prefs.excludedIngredientIds);
  return {
    allergens: recipe.allergens.filter((allergen) => allergenSet.has(allergen)),
    ingredientIds: recipe.ingredientIds.filter((id) => ingredientSet.has(id)),
  };
}

/** True når retten skal SKJULES gitt brukerens allergen-/ingrediensutelatelser. */
export function isRecipeExcluded(recipe: ExcludableRecipe, prefs: ExclusionPrefs): boolean {
  const hits = recipeExclusionHits(recipe, prefs);
  return hits.allergens.length > 0 || hits.ingredientIds.length > 0;
}

/** True når brukeren faktisk har valgt minst én utelatelse (ellers er det ingenting å skjule). */
export function hasAnyExclusion(prefs: ExclusionPrefs): boolean {
  return prefs.excludedAllergens.length > 0 || prefs.excludedIngredientIds.length > 0;
}

/** Deler retter i synlige og skjulte (skjult = matcher en utelatelse). Bevarer rekkefølgen. */
export function partitionByExclusions<T extends ExcludableRecipe>(
  recipes: readonly T[],
  prefs: ExclusionPrefs,
): { visible: T[]; hidden: T[] } {
  const visible: T[] = [];
  const hidden: T[] = [];
  for (const recipe of recipes) {
    if (isRecipeExcluded(recipe, prefs)) hidden.push(recipe);
    else visible.push(recipe);
  }
  return { visible, hidden };
}
