// Server-side lesing av EKTE linjenivå-substitusjoner (ingredient_substitutions, ADR 0124) for en
// oppskrift, lagt på per forespørsel – samme mønster som live brukervurderinger (live-ratings.ts).
//
// Den innbakte visningen bærer EKSEMPEL-substitusjoner (recipe-substitutions.ts). Når databasen har
// ekte substitusjoner for oppskriften, FORETREKKER vi dem (erstatter eksempelet for HELE oppskriften,
// akkurat som ekte brukervurderinger erstatter eksempelstemmene). Tom DB → behold eksempelet.
//
// recipeId i visningen er en fixture-id (f.eks. «recipe-eggerore»); DB-en bruker lagrings-uuid. Vi
// bygger bro med den deterministiske mappingen seeden bruker (createFixtureIdToUuidMapper).

import type { Ingredient } from "@etisk-mat/domain";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { loadPublishedPipelineData } from "@/data/published-recipes";
import { resolveLineSubstitutions, type LineSubstitutionView } from "@/data/recipe-substitutions";
import { loadSubstitutionsForRecipe } from "@/lib/supabase/ingredient-substitution";

// Korpus for navneoppslag på alternativene – samme sett som visningen ellers bruker (Matvaretabellen
// + pipeline-utkast).
const corpusById = new Map<string, Ingredient>([
  ...matvaretabellenImport.ingredients.map((ingredient) => [ingredient.id, ingredient] as const),
  ...loadPublishedPipelineData().ingredientDrafts.map(
    (ingredient) => [ingredient.id, ingredient] as const,
  ),
]);

// Samme deterministiske mapping som dev-seeden (ADR 0049): fixture-id → lagrings-uuid.
const mapRecipeId = createFixtureIdToUuidMapper();

/**
 * Henter ekte linjenivå-substitusjoner for en oppskrift (på fixture-id) som en
 * `recipeIngredientPosition` → visning-map. Returnerer `null` når Supabase ikke er konfigurert, kallet
 * feiler, eller oppskriften ikke har ekte substitusjoner – da beholder kalleren eksempeldataene.
 * Kaster aldri.
 */
export async function getLiveLineSubstitutions(
  recipeFixtureId: string,
): Promise<Map<number, LineSubstitutionView> | null> {
  if (typeof window !== "undefined") {
    throw new Error("getLiveLineSubstitutions er kun server-side (service-role).");
  }
  try {
    const substitutions = await loadSubstitutionsForRecipe(mapRecipeId(recipeFixtureId));
    if (substitutions.length === 0) return null;
    return resolveLineSubstitutions(
      substitutions,
      (ingredientId) => corpusById.get(ingredientId)?.canonicalName ?? ingredientId,
    );
  } catch {
    return null;
  }
}
