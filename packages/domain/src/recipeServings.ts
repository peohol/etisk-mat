import type { ExtractedRecipe } from "./extractedRecipe";
import { countWordValue } from "./quantityNotation";
import type { Recipe } from "./recipe";

/**
 * Hvor antallet porsjoner kommer fra (#674). Alle tall per porsjon bygger på antallet, så det skal komme
 * fra kilden. Oppgir kilden det ikke, merker koden antallet som et anslag (`servingsNotInSource`), og
 * oppskriften holdes tilbake. Rene funksjoner uten LLM.
 */

const words = (text: string): string[] =>
  text
    .toLowerCase()
    .normalize("NFC")
    .split(/[^\p{L}\d]+/u)
    .filter(Boolean);

/** Råkilden uten HTML-merking, som ord, slik at «<b>4</b> porsjoner» finnes igjen som «4 porsjoner». */
const sourceWords = (rawSource: string): string =>
  ` ${words(rawSource.replace(/<[^>]*>|&nbsp;/g, " ")).join(" ")} `;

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
  const quoted = words(servingsText);
  if (quoted.length === 0 || !sourceWords(rawSource).includes(` ${quoted.join(" ")} `)) {
    return `"servingsText" («${servingsText}») står ikke ordrett i kilden. Kopier kildens ord, eller utelat "servings".`;
  }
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

/** Merker antallet som anslag når uthentingen ikke fant det i kilden, og fjerner merket ellers. */
export function withServingsOrigin(
  recipe: Recipe,
  extract: Pick<ExtractedRecipe, "servings">,
): Recipe {
  const { servingsNotInSource: _previous, ...rest } = recipe;
  return extract.servings === undefined ? { ...rest, servingsNotInSource: true } : rest;
}

/**
 * Kan oppskriften stå i katalogen? Den må være publisert, og antallet porsjoner må komme fra kilden,
 * ellers bygger alle tall per porsjon på et anslag (#674).
 */
export function isReadyForCatalog(recipe: Pick<Recipe, "status" | "servingsNotInSource">): boolean {
  return recipe.status === "published" && recipe.servingsNotInSource !== true;
}
