// Utgangspunktet for admin-redigering av en oppskrift (ADR 0152/0160, issue #601): hva editoren ble
// bygget fra, og et fingeravtrykk av det, så lagringen kan avvise en redigering hvis oppskriften er
// endret siden editoren ble åpnet. Rent og testbart; ingen I/O.

import {
  applyRecipeOverride,
  planReviewResolutions,
  type Recipe,
  type RecipeOverride,
  type RecipeStep,
  type ReviewIssue,
  type ReviewResolution,
  type ReviewResolutionPlan,
} from "@etisk-mat/domain";
import { computeSnapshotHash } from "@etisk-mat/matvaretabellen";
import { nameByIngredientId } from "@/data/recipe-edit-facts";

/** Meldingen admin får når utgangspunktet er endret. Ingenting er skrevet når den vises. */
export const STALE_RECIPE_EDIT_MESSAGE =
  "Oppskriften er endret siden du åpnet den. Last inn siden på nytt.";

/**
 * Fingeravtrykk av feltene editoren redigerer: ingredienslinjene (som lagringen slår opp per
 * posisjon), stegene slik editoren viser dem, utstyr og detaljer. Ny kjøring, en annen redigering
 * eller angre endrer minst ett av dem, og da stemmer ikke fingeravtrykket lenger.
 *
 * `steps` er de autoritative/utledede stegene editoren fikk (`resolveGuidedSteps`), sendt inn her så
 * funksjonen forblir ren. Verdien går gjennom JSON først, så et felt satt til `undefined` og et
 * manglende felt gir samme fingeravtrykk.
 */
export function recipeEditFingerprint(recipe: Recipe, steps: readonly RecipeStep[]): string {
  const editable = {
    ingredients: recipe.ingredients,
    steps,
    equipment: recipe.equipment,
    title: recipe.title,
    description: recipe.description ?? null,
    servings: recipe.servings,
    totalTimeMinutes: recipe.totalTimeMinutes ?? null,
  };
  return computeSnapshotHash(JSON.parse(JSON.stringify(editable)));
}

/**
 * En kandidats oppskrift «slik den blir» (ADR 0160): fil-oppskriften med lagrede problemløsninger
 * planlagt inn (samme planlegger som worker-apply, ADR 0149) og admin-overlegget anvendt sist.
 *
 * Vurderingssiden viser og bygger editoren fra denne, og lagringen MÅ starte fra den samme – ellers
 * peker linjeposisjonene fra editoren på feil linje når en løsning fjerner en linje (issue #601).
 * En malformet løsning eller et ugyldig overlegg velter aldri siden: da hoppes det laget over, likt
 * for visning og lagring.
 */
export function candidateRecipeAsItWillBe(input: {
  fileRecipe: Recipe;
  issues: readonly ReviewIssue[];
  resolutions: readonly ReviewResolution[];
  override: RecipeOverride | null | undefined;
  now: string;
}): { recipe: Recipe; plan: ReviewResolutionPlan | null } {
  let recipe = input.fileRecipe;
  let plan: ReviewResolutionPlan | null = null;
  if (input.resolutions.length > 0) {
    try {
      plan = planReviewResolutions(input.fileRecipe, input.issues, input.resolutions, input.now);
      recipe = plan.recipe;
    } catch {
      plan = null;
    }
  }
  if (input.override) {
    try {
      recipe = applyRecipeOverride(recipe, input.override, (id) => nameByIngredientId.get(id));
    } catch {
      // Ugyldig overlegg: vis/rediger oppskriften uten det.
    }
  }
  return { recipe, plan };
}
