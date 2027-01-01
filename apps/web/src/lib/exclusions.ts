import {
  mayContainAnyAllergen,
  type Allergen,
  type RecipeAllergens,
  type UserPreferences,
} from "@etisk-mat/domain";

/* Ren, rammeverk-uavhengig logikk for å skjule retter brukeren har valgt bort – enten fordi vi ikke kan
   utelukke et valgt allergen (#722), eller fordi de har en ingrediens brukeren har lagt i «unngå»-lista.
   Holdes adskilt fra React slik at den kan enhetstestes og deles av oppskriftslisten og søket. */

export interface ExcludableRecipe {
  /** Allergenene i retten, også de som varierer mellom merker eller er ukjente. */
  allergens: RecipeAllergens;
  /** Distinkte ingrediens-id-er i retten. */
  ingredientIds: string[];
}

export interface ExclusionPrefs {
  excludedAllergens: readonly Allergen[];
  excludedIngredientIds: readonly string[];
}

/** Det brukeren har valgt bort i matprofilen. */
export const exclusionsOf = ({
  excludedAllergens = [],
  excludedIngredientIds = [],
}: Partial<UserPreferences["ingredients"]>): ExclusionPrefs => ({
  excludedAllergens,
  excludedIngredientIds,
});

/** True når retten skal SKJULES gitt brukerens allergen-/ingrediensutelatelser. */
export function isRecipeExcluded(recipe: ExcludableRecipe, prefs: ExclusionPrefs): boolean {
  return (
    mayContainAnyAllergen(recipe.allergens, prefs.excludedAllergens) ||
    recipe.ingredientIds.some((id) => prefs.excludedIngredientIds.includes(id))
  );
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
