import { z } from "zod";
import type { ExtractedRecipe } from "./extractedRecipe";
import {
  countWordValue,
  normalizeQuantityText,
  numberRanges,
  withoutNumberRanges,
} from "./quantityNotation";
import type { Recipe } from "./recipe";
import { hasServingRole } from "./recipeCategory";
import { isQuotedFromSource } from "./sourceText";
import { gramsForServings } from "./standardPortion";

/**
 * Hvor antallet porsjoner kommer fra (#674). Alle tall per porsjon bygger på antallet, så det skal komme
 * fra kilden. Oppgir kilden det ikke, merker koden antallet som et anslag (`servingsNotInSource`), og
 * oppskriften holdes tilbake til anslaget er foreslått av én agent og godkjent av en annen
 * (`servingsEstimateApproved`). Et godkjent anslag vises alltid merket. Oppgir kilden et intervall, regner
 * koden ut antallet, og leseren ser hele intervallet (`servingsRange`). Rene funksjoner uten LLM.
 */

/** Et intervall av porsjoner slik kilden oppgir det («6–8 porsjoner»). */
export const ServingsRange = z
  .object({ min: z.number().int().positive(), max: z.number().int().positive() })
  .refine((range) => range.min < range.max, { message: "min må være lavere enn max." });
export type ServingsRange = z.infer<typeof ServingsRange>;

/**
 * Antallet vi regner med når kilden oppgir et intervall: midten, rundet opp («1–2» er 2, «6–8» er 7).
 * Regelen er avgjort av repo-eier (avklaring 4e3b0f5f) og står bare her.
 */
export function servingsForRange({ min, max }: ServingsRange): number {
  return Math.ceil((min + max) / 2);
}

type ExtractedServings = Pick<ExtractedRecipe, "servings" | "servingsText">;

/**
 * Tallene i teksten som ikke er en del av et intervall. Et endepunkt i «6–8» er ikke et antall kilden oppgir.
 * Et tall som er skrevet sammen med noe annet («12b»), er `NaN`: det finnes, men er ikke et antall.
 */
function exactNumbers(text: string): number[] {
  return withoutNumberRanges(normalizeQuantityText(text))
    .split(/[^\p{L}\d]+/u)
    .flatMap((word) => (/\d/.test(word) ? Number(word) : (countWordValue(word) ?? [])));
}

/**
 * Intervallet i kildens ord om porsjonene, eller `null` når de ikke oppgir nøyaktig ett med hele tall. Står
 * det også et eksakt tall («Serves 4, ready in 10–15 minutes»), kan intervallet gjelde noe annet.
 */
function statedServingsRange(servingsText: string): ServingsRange | null {
  const ranges = numberRanges(normalizeQuantityText(servingsText));
  if (ranges.length !== 1 || exactNumbers(servingsText).length > 0) return null;
  const { low, high } = ranges[0]!;
  const parsed = ServingsRange.safeParse({ min: Number(low), max: Number(high) });
  return parsed.success ? parsed.data : null;
}

/**
 * Antallet uthentingen fant i kilden, eller `null`. Et eksakt tall går foran. Har uthentingen bare et
 * intervall, regner koden ut antallet, og hele intervallet følger med til leseren.
 */
export function sourceServings(
  extract: ExtractedServings,
): { servings: number; range?: ServingsRange } | null {
  if (extract.servings !== undefined) return { servings: extract.servings };
  const range = extract.servingsText ? statedServingsRange(extract.servingsText) : null;
  return range ? { servings: servingsForRange(range), range } : null;
}

/**
 * Hvorfor antallet i uthentingen ikke er belagt i kilden, eller `null` når det er det (eller når det
 * ikke er oppgitt). `servingsText` må stå ordrett i råkilden og inneholde antallet, som siffer eller ord,
 * eller et intervall når `servings` er utelatt.
 */
export function unsupportedServingsReason(
  extract: ExtractedServings,
  rawSource: string,
): string | null {
  const { servings, servingsText } = extract;
  if (servingsText === undefined) {
    return servings === undefined
      ? null
      : '"servings" krever "servingsText" med kildens egne ord om porsjonene. Oppgir ikke kilden antallet, utelat begge.';
  }
  if (!isQuotedFromSource(servingsText, rawSource)) {
    return `"servingsText" («${servingsText}») står ikke ordrett i kilden. Kopier kildens ord, eller utelat begge feltene.`;
  }
  if (servings === undefined) {
    return statedServingsRange(servingsText) !== null
      ? null
      : `«${servingsText}» oppgir ikke bare et intervall av porsjoner. Ta med "servings" når kilden oppgir et tall, siter bare ordene om porsjonene, eller utelat begge.`;
  }
  if (!exactNumbers(servingsText).includes(servings)) {
    return statedServingsRange(servingsText) !== null
      ? `«${servingsText}» er et intervall. Utelat "servings", så regner pipelinen ut antallet.`
      : `"servings" er ${servings}, men «${servingsText}» oppgir ikke det tallet.`;
  }
  return null;
}

/** Feilmelding når oppskriften har et annet antall porsjoner enn det kilden gir, ellers `null`. */
export function servingsMismatch(
  extract: ExtractedServings,
  recipe: Pick<Recipe, "servings">,
): string | null {
  const stated = sourceServings(extract);
  return stated === null || stated.servings === recipe.servings
    ? null
    : `Kilden oppgir ${stated.range ? `et intervall som gir ${stated.servings}` : stated.servings} porsjoner, men oppskriften har ${recipe.servings}. Bruk kildens antall.`;
}

/**
 * Setter hvor antallet kommer fra: merker det som anslag når uthentingen ikke fant det i kilden, og regner
 * det ut når kilden oppgir et intervall. En tidligere godkjenning faller alltid bort: den gjaldt antallet i
 * den forrige standardiseringen.
 */
export function withServingsOrigin(recipe: Recipe, extract: ExtractedServings): Recipe {
  const {
    servingsNotInSource: _origin,
    servingsEstimateApproved: _approval,
    servingsRange: _range,
    ...rest
  } = recipe;
  const stated = sourceServings(extract);
  if (stated === null) return { ...rest, servingsNotInSource: true };
  return stated.range ? { ...rest, servings: stated.servings, servingsRange: stated.range } : rest;
}

/** Feltene som sier hvor antallet porsjoner kommer fra. */
export type ServingsOrigin = Pick<
  Recipe,
  "servingsNotInSource" | "servingsEstimateApproved" | "servingsRange"
>;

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
 * Kan oppskriften stå i katalogen? Den må være publisert og ha en serveringsrolle (#825), og antallet porsjoner
 * må komme fra kilden eller være et godkjent anslag (#674).
 */
export function isReadyForCatalog(
  recipe: Pick<Recipe, "status" | "categories"> & ServingsOrigin,
): boolean {
  return recipe.status === "published" && hasServingRole(recipe) && !hasUndecidedServings(recipe);
}
