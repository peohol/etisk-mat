import type { CookedForm } from "./cookedForm";
import type { Ingredient } from "./ingredient";
import {
  portionCaseOf,
  portionProblems,
  portionSignals,
  type EnergyBasis,
  type PortionEnergy,
} from "./portionControl";
import type { Recipe } from "./recipe";
import { differsFromSource, statedServings } from "./recipeServings";

/* Gjør appens beregnede tall for en oppskrift om til det porsjonskontrollen trenger, og prøver en vurdering mot regelen. */

/** Tallene for oppskriften, regnet ut av kalleren. Linjene står i samme rekkefølge som ingrediensene. */
export interface PortionNumbers {
  /** `null` når for lite av energien er kjent. */
  energyPerServingKcal: number | null;
  ingredientContributions: readonly {
    nutrients: { kcal?: number | undefined };
    /** Det som spises av linjen. */
    eatenGrams?: number | undefined;
  }[];
}

/** Hvor mye av energien som følger hver person, og hvor mye som deles på dem. `null` når for lite av den er kjent. */
export function energyBasis(
  { ingredients, servings }: Pick<Recipe, "ingredients" | "servings">,
  { energyPerServingKcal, ingredientContributions }: PortionNumbers,
): EnergyBasis | null {
  if (energyPerServingKcal === null) return null;
  const perPersonKcal = ingredients.reduce(
    (sum, { gramPerServing }, index) =>
      gramPerServing === undefined
        ? sum
        : sum + (ingredientContributions[index]?.nutrients.kcal ?? 0) / servings,
    0,
  );
  return { perPersonKcal, sharedKcal: (energyPerServingKcal - perPersonKcal) * servings };
}

export type CookedFormOf = (ingredientId: string) => CookedForm | undefined;

/** Ferdig vekt av tilbehøret hver person får. Tørr ris og pasta regnes om til kokt med Matvaretabellens forhold. */
export const cookedPerPersonGrams = (
  { ingredients }: Pick<Recipe, "ingredients">,
  cookedFormOf: CookedFormOf,
): number =>
  ingredients.reduce(
    (sum, { ingredientId, gramPerServing = 0 }) =>
      sum + gramPerServing / (cookedFormOf(ingredientId)?.dryFraction ?? 1),
    0,
  );

/** Tallene kontrollen trenger. `ingredientsById` er ingrediensene oppskriften er regnet med. */
export const portionFacts = (
  recipe: Recipe,
  numbers: PortionNumbers,
  ingredientsById: ReadonlyMap<string, Ingredient>,
  sidesKcal: number,
): PortionEnergy => ({
  energy: energyBasis(recipe, numbers),
  cookedPerPersonGrams: cookedPerPersonGrams(recipe, (id) => ingredientsById.get(id)?.cookedForm),
  sidesKcal,
  lines: recipe.ingredients.flatMap((line, index) => {
    const ingredient = ingredientsById.get(line.ingredientId);
    const grams = numbers.ingredientContributions[index]?.eatenGrams;
    return ingredient ? [{ line, ingredient, grams }] : [];
  }),
});

/**
 * Får agentene velge et annet antall enn det kilden oppgir, i nye oppskrifter? Krever repo-eiers ja («Mandat og godkjenning»
 * punkt 3). De 38 første oppskriftene er vurdert etter et eget ja og berøres ikke.
 */
export const AGENTS_MAY_CHANGE_SOURCE_SERVINGS: boolean = false;

/**
 * Hvorfor en vurdering ikke kan brukes, eller `null`. `after` er oppskriften med vurderingen, og `facts` tallene for den.
 * Kildens antall står når det er innenfor, og hvert avvik må være godtatt ved navn.
 */
export function portionDecisionProblem(
  after: Recipe,
  facts: PortionEnergy,
  mayChangeSource = AGENTS_MAY_CHANGE_SOURCE_SERVINGS,
): string | null {
  const { source = {}, review } = after.portions ?? {};
  const portion = portionCaseOf(after, facts);
  const stated = statedServings(source);
  if (stated !== undefined && after.servings !== stated) {
    if (!portion)
      return `For lite av energien i retten er kjent til å velge et annet antall enn kildens (${stated}).`;
    if (portionSignals(portion, undefined, stated).length === 0)
      return `Kildens antall (${stated}) gir en vanlig porsjon, så det skal beholdes.`;
    // Et annet antall i kildens intervall er fortsatt kildens.
    if (!mayChangeSource && differsFromSource(after.servings, source))
      return `Kilden oppgir ${stated}. Agentene har ikke lov til å velge et annet antall ennå.`;
  }
  const signals = portion ? portionSignals(portion) : [];
  const unused = review?.accepted?.signals.filter((signal) => !signals.includes(signal)) ?? [];
  if (unused.length > 0) return `Porsjonen har ikke avviket du godtar: ${unused.join(", ")}.`;
  const open = portionProblems(after, facts).filter(({ blocking }) => blocking);
  return open.length > 0 ? open.map(({ message }) => message).join(" ") : null;
}
