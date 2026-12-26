import type { ExtractedRecipe } from "./extractedRecipe";
import { countWordValue } from "./quantityNotation";
import type { Recipe } from "./recipe";
import { isQuotedFromSource } from "./sourceText";
import { gramsForServings } from "./standardPortion";

/**
 * Hvor antallet porsjoner kommer fra (#674). Alle tall per porsjon bygger på antallet, så det skal komme
 * fra kilden. Oppgir kilden det ikke, merker koden antallet som et anslag (`servingsNotInSource`), og
 * oppskriften holdes tilbake til anslaget er foreslått av én agent og godkjent av en annen
 * (`servingsEstimateApproved`). Et godkjent anslag vises alltid merket. Rene funksjoner uten LLM.
 */

/**
 * Hvorfor antallet i uthentingen ikke er belagt i kilden, eller `null` når det er det (eller når det
 * ikke er oppgitt). `servingsText` må stå ordrett i råkilden og inneholde antallet, som siffer eller ord.
 */
export function unsupportedServingsReason(
  extract: Pick<ExtractedRecipe, "servings" | "servingsText">,
  rawSource: string,
): string | null {
  const { servings, servingsText } = extract;
  if (servings === undefined) return null;
  if (servingsText === undefined) {
    return '"servings" krever "servingsText" med kildens egne ord om porsjonene. Oppgir ikke kilden antallet, utelat begge.';
  }
  if (!isQuotedFromSource(servingsText, rawSource)) {
    return `"servingsText" («${servingsText}») står ikke ordrett i kilden. Kopier kildens ord, eller utelat "servings".`;
  }
  const quoted = servingsText.split(/[^\p{L}\d]+/u);
  if (!quoted.some((word) => Number(word) === servings || countWordValue(word) === servings)) {
    return `"servings" er ${servings}, men «${servingsText}» oppgir ikke det tallet.`;
  }
  return null;
}

/** Feilmelding når oppskriften har et annet antall porsjoner enn kilden, ellers `null`. */
export function servingsMismatch(
  extract: Pick<ExtractedRecipe, "servings">,
  recipe: Pick<Recipe, "servings">,
): string | null {
  return extract.servings === undefined || extract.servings === recipe.servings
    ? null
    : `Kilden oppgir ${extract.servings} porsjoner, men oppskriften har ${recipe.servings}. Bruk kildens antall.`;
}

/**
 * Merker antallet som anslag når uthentingen ikke fant det i kilden, og fjerner merket ellers. En tidligere
 * godkjenning faller alltid bort: den gjaldt antallet i den forrige standardiseringen.
 */
export function withServingsOrigin(
  recipe: Recipe,
  extract: Pick<ExtractedRecipe, "servings">,
): Recipe {
  const { servingsNotInSource: _origin, servingsEstimateApproved: _approval, ...rest } = recipe;
  return extract.servings === undefined ? { ...rest, servingsNotInSource: true } : rest;
}

/** Feltene som sier hvor antallet porsjoner kommer fra. */
export type ServingsOrigin = Pick<Recipe, "servingsNotInSource" | "servingsEstimateApproved">;

/** Er antallet porsjoner et anslag ingen har godkjent ennå? Da holdes oppskriften tilbake (#674). */
export function hasUndecidedServings(recipe: ServingsOrigin): boolean {
  return recipe.servingsNotInSource === true && recipe.servingsEstimateApproved !== true;
}

/**
 * Setter et godkjent anslag på antall porsjoner. Merket om at kilden ikke oppgir det, blir stående. Linjer
 * med én standardporsjon per person (`gramPerServing`) regnes om til det nye antallet, også i stegene.
 */
export function withApprovedServingsEstimate(recipe: Recipe, servings: number): Recipe {
  const ingredients = recipe.ingredients.map((line) => {
    if (line.gramPerServing === undefined) return line;
    const grams = gramsForServings(line.gramPerServing, servings);
    return { ...line, displayQuantity: grams, canonicalQuantity: grams };
  });
  return {
    ...recipe,
    servings,
    servingsNotInSource: true,
    servingsEstimateApproved: true,
    ingredients,
    ...(recipe.structuredSteps
      ? {
          structuredSteps: recipe.structuredSteps.map((step) => ({
            ...step,
            ingredientRefs: step.ingredientRefs.map((ref) => {
              // Et steg som bare bruker en del av mengden, får samme andel av den nye.
              const perPerson = recipe.ingredients[ref.recipeIngredientPosition]?.gramPerServing;
              return perPerson === undefined || ref.displayQuantity === undefined
                ? ref
                : {
                    ...ref,
                    displayQuantity: Math.round((ref.displayQuantity * servings) / recipe.servings),
                  };
            }),
          })),
        }
      : {}),
  };
}

/**
 * Kan oppskriften stå i katalogen? Den må være publisert, og antallet porsjoner må komme fra kilden eller
 * være et godkjent anslag (#674).
 */
export function isReadyForCatalog(recipe: Pick<Recipe, "status"> & ServingsOrigin): boolean {
  return recipe.status === "published" && !hasUndecidedServings(recipe);
}
