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
import { PORTION_REFERENCE_VERSION } from "./portionReference";
import type { PortionDecision, RecipePortions, SourceServings } from "./recipePortions";
import { ServingsRange } from "./servingsRange";
import { gramsForServings } from "./standardPortion";

/**
 * Hvor antallet porsjoner kommer fra (#674). Alle tall per porsjon bygger på antallet, så det skal komme
 * fra kilden. Oppgir kilden det ikke, merker koden antallet som et anslag (`servingsNotInSource`), og
 * oppskriften holdes tilbake til anslaget er foreslått av én agent og godkjent av en annen
 * (`servingsEstimateApproved`). Et godkjent anslag vises alltid merket. Oppgir kilden et intervall, regner
 * koden ut antallet, og leseren ser hele intervallet (`servingsRange`). Rene funksjoner uten LLM.
 */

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

/** Kildens ord og tall om porsjonene, slik de lagres med oppskriften (ADR 20270101-h4x4). */
export function sourceServingsRecord(extract: ExtractedServings): SourceServings {
  const { servingsText: text } = extract;
  const stated = sourceServings(extract);
  return {
    ...(text !== undefined ? { text } : {}),
    ...(stated?.range ? { range: stated.range } : stated ? { servings: stated.servings } : {}),
  };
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

const sameWords = (a?: string, b?: string): boolean =>
  a !== undefined && b !== undefined && a.replace(/\s+/g, " ") === b.replace(/\s+/g, " ");

/** Sier kilden det samme om porsjonene som da de ble vurdert? */
const isSameSource = (before: SourceServings, now: SourceServings): boolean =>
  sameWords(before.text, now.text) ||
  (before.servings === now.servings &&
    before.range?.min === now.range?.min &&
    before.range?.max === now.range?.max);

/**
 * Setter hvor antallet kommer fra: merker det som anslag når uthentingen ikke fant det i kilden, og regner det ut når kilden
 * oppgir et intervall. Kildens egne ord følger med i `portions.source`. Sier kilden det samme som da porsjonene ble vurdert,
 * gjelder vurderingen fortsatt. Et anslag må likevel godkjennes på nytt: det gjaldt mengdene i den forrige standardiseringen.
 */
export function withServingsOrigin(recipe: Recipe, extract: ExtractedServings): Recipe {
  const { portions, ...rest } = withoutServingsOrigin(recipe);
  const stated = sourceServings(extract);
  const source = sourceServingsRecord(extract);
  if (portions?.review && isSameSource(portions.source, source)) {
    const { servingsEstimateApproved: _approval, ...reviewed } = withPortions(rest, portions);
    return reviewed;
  }
  const known: Recipe = { ...rest, portions: { ...portions, source } };
  if (stated === null) return { ...known, servingsNotInSource: true };
  return stated.range
    ? { ...known, servings: stated.servings, servingsRange: stated.range }
    : known;
}

function withoutServingsOrigin({
  servingsNotInSource: _origin,
  servingsEstimateApproved: _approval,
  servingsRange: _range,
  ...recipe
}: Recipe): Recipe {
  return recipe;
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
 * Samme mat delt på et annet antall. Linjer med én standardporsjon per person (`gramPerServing`) regnes om til det nye
 * antallet, også i stegene.
 */
export function withServings(recipe: Recipe, servings: number): Recipe {
  if (servings === recipe.servings) return recipe;
  const ingredients = recipe.ingredients.map((line) => {
    if (line.gramPerServing === undefined) return line;
    const grams = gramsForServings(line.gramPerServing, servings);
    return { ...line, displayQuantity: grams, canonicalQuantity: grams };
  });
  return {
    ...recipe,
    servings,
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
 * Det kilden sier om porsjonene. En oppskrift fra før `portions` fantes, har ikke kildens ord. Er antallet der ikke merket som
 * et anslag, er det kildens, så en vurdering aldri kan ta det for et anslag.
 */
export function knownSourceServings(
  recipe: Pick<Recipe, "servings" | "portions"> & ServingsOrigin,
): SourceServings {
  const source = recipe.portions?.source ?? {};
  if (statedServings(source) !== undefined || recipe.servingsNotInSource) return source;
  return recipe.servingsRange
    ? { ...source, range: recipe.servingsRange }
    : { ...source, servings: recipe.servings };
}

/** Setter et godkjent anslag på antall porsjoner. Merket om at kilden ikke oppgir det, blir stående. */
export const withApprovedServingsEstimate = (recipe: Recipe, servings: number): Recipe => ({
  ...withServings(recipe, servings),
  servingsNotInSource: true,
  servingsEstimateApproved: true,
});

/**
 * Oppskriften med en ny vurdering av porsjonene. Antallet i vurderingen blir standardporsjonene. Kildens ord står, også når
 * vurderingen ikke gjentar dem. Oppgir kilden verken antall eller intervall, er antallet et godkjent anslag.
 */
export function withPortions(
  recipe: Recipe,
  portions: Omit<RecipePortions, "source"> & Partial<Pick<RecipePortions, "source">>,
): Recipe {
  const source = portions.source ?? knownSourceServings(recipe);
  const next = { ...recipe, portions: { ...portions, source } };
  if (portions.review === undefined) return next;
  const { servings } = portions.review;
  const reviewed = withoutServingsOrigin(withServings(next, servings));
  if (source.servings !== undefined) return reviewed;
  const { range } = source;
  if (!range) return { ...reviewed, servingsNotInSource: true, servingsEstimateApproved: true };
  // Kildens intervall vises bare når standardporsjonene ligger i det.
  const isInRange = servings >= range.min && servings <= range.max;
  return isInRange ? { ...reviewed, servingsRange: range } : reviewed;
}

/** Oppskriften med en agents vurdering, gjort mot referansene som gjelder nå. */
export const withPortionDecision = (
  recipe: Recipe,
  { review, ...portions }: PortionDecision,
): Recipe =>
  withPortions(recipe, {
    ...portions,
    review: { ...review, reference: PORTION_REFERENCE_VERSION },
  });

/** Antallet vi regner med ut fra kilden alene: kildens tall, eller midten av intervallet. */
export const statedServings = ({ servings, range }: SourceServings): number | undefined =>
  range ? servingsForRange(range) : servings;

/** Oppgir kilden et antall som `servings` er et annet enn? Et antall i kildens intervall er kildens. */
export function differsFromSource(
  servings: number,
  { servings: stated, range }: SourceServings,
): boolean {
  if (range) return servings < range.min || servings > range.max;
  return stated !== undefined && servings !== stated;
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
