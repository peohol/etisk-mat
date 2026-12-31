import { withApprovedServingsEstimate, type Recipe } from "@etisk-mat/domain";
import type {
  CorrectionChange,
  MealPart,
  PortionAssessment,
  RecipePortionAssessment,
  ReferenceRange,
} from "@/lib/portion-assessment";

/* Porsjonsmodellene i utredningen (docs/plans/porsjonssystem/). Rene funksjoner uten oppslag. Brukes ikke av nettstedet. */

/** Flere standardporsjoner enn dette prøves ikke. Dekker boller, kjeks og dipp. */
const MAX_SERVINGS = 40;

/** Retter dokumenterte feil i oppskriften. En rettet mengde står i gram, så den ikke avhenger av en stykkvekt. */
export function corrected(recipe: Recipe, changes: readonly CorrectionChange[]): Recipe {
  const removed = new Set(
    changes.flatMap((change) => (change.type === "remove" ? [change.line] : [])),
  );
  const lineFor = (index: number) => {
    const line = recipe.ingredients[index];
    if (line === undefined) throw new Error(`${recipe.id} har ingen linje ${index}.`);
    return line;
  };
  const ingredients = [...recipe.ingredients];
  let { servings } = recipe;
  for (const change of changes) {
    if (change.type === "servings") servings = change.value;
    if (change.type === "remove") lineFor(change.line);
    if (change.type === "ingredient")
      ingredients[change.line] = { ...lineFor(change.line), ingredientId: change.ingredientId };
    if (change.type === "grams") {
      const {
        countedUnit: _unit,
        unspecifiedQuantity: _unspecified,
        unspecifiedAccepted: _accepted,
        displayQuantityMin: _min,
        edibleWeight: _edible,
        measuredAs: _measured,
        ...line
      } = lineFor(change.line);
      ingredients[change.line] = {
        ...line,
        ingredientId: ingredients[change.line]!.ingredientId,
        ...inGrams(change.value),
      };
    }
    if (change.type === "add")
      ingredients.push({
        ingredientId: change.ingredientId,
        optional: false,
        ...inGrams(change.grams),
      });
  }
  const kept = ingredients.filter((_, index) => !removed.has(index));
  return withServings({ ...recipe, ingredients: kept }, servings);
}

const inGrams = (grams: number) =>
  ({
    displayQuantity: grams,
    displayUnit: "g",
    canonicalQuantity: grams,
    canonicalUnit: "g",
  }) as const;

/** Samme mat delt på et annet antall. Tilbehør regnet per person (`gramPerServing`) følger antallet, som i appen. */
export const withServings = (recipe: Recipe, servings: number): Recipe =>
  servings === recipe.servings ? recipe : withApprovedServingsEstimate(recipe, servings);

/** Energien i en oppskrift: det som deles på porsjonene, og det hver person får uansett. */
export interface EnergyBasis {
  sharedKcal: number;
  perPersonKcal: number;
}
export const kcalPerServing = ({ sharedKcal, perPersonKcal }: EnergyBasis, servings: number) =>
  sharedKcal / servings + perPersonKcal;

const COUNTS = Array.from({ length: MAX_SERVINGS }, (_, index) => index + 1);
/** Hvor langt det er fra ett antall til et annet. Dobbelt og halvparten er like langt. */
const distance = (a: number, b: number) => Math.abs(Math.log(a / b));
const nearest = (counts: readonly number[], cost: (count: number) => number): number | undefined =>
  counts.reduce<number | undefined>(
    (best, count) => (best === undefined || cost(count) < cost(best) ? count : best),
    undefined,
  );

/** Modell C: antallet som gir energien nærmest referansen for måltidet, uten å se på noe annet. */
export const energyNormalizedServings = (
  energy: EnergyBasis,
  { reference }: ReferenceRange,
): number => nearest(COUNTS, (count) => distance(kcalPerServing(energy, count), reference))!;

export const isWithin = (value: number, { low, high }: Pick<ReferenceRange, "low" | "high">) =>
  value >= low && value <= high;

export interface PortionCase {
  servings: number;
  energy: EnergyBasis;
  /** Ferdig vekt av hele oppskriften, når den kan anslås. */
  cookedGrams?: { low: number; high: number } | undefined;
  mealPart: MealPart;
  primaryMeal?: RecipePortionAssessment["primaryMeal"];
  /** Energien i det retten spises med, når det er kjent. */
  sidesKcal?: number | undefined;
  /** Vanlig porsjon for denne typen rett. Går foran gruppen retten hører til. */
  typicalGrams?: Pick<ReferenceRange, "low" | "high"> | undefined;
}

/** Et måltid som gjerne er én enkelt ting, så en bolle eller en neve nøtter kan måles mot hele måltidet. */
const SINGLE_ITEM_MEAL = "mellommaltid";

/** Energien vi venter av porsjonen, etter måltidet og hva retten er i det. `null` når energi ikke er et fornuftig mål. */
export function expectedKcal(
  { mealPart, primaryMeal, sidesKcal }: Pick<PortionCase, "mealPart" | "primaryMeal" | "sidesKcal">,
  { meals, mainPartShare }: PortionAssessment["references"],
): ReferenceRange | null {
  const meal = primaryMeal && meals[primaryMeal];
  if (!meal || mealPart === "tilbehor") return null;
  // En forrett til middag er ikke en liten middag.
  if (mealPart === "annet" && primaryMeal !== SINGLE_ITEM_MEAL) return null;
  if (mealPart !== "trenger_tilbehor") return meal;
  if (sidesKcal && sidesKcal < meal.low)
    return {
      low: meal.low - sidesKcal,
      reference: meal.reference - sidesKcal,
      high: meal.high - sidesKcal,
    };
  return {
    low: meal.low * mainPartShare.low,
    reference: meal.reference * mainPartShare.reference,
    high: meal.high * mainPartShare.high,
  };
}

export type PortionSignal = "lite energi" | "mye energi" | "lite mat" | "mye mat";

/** Avviket oppgis som hvor langt utenfor grensen porsjonen er, som `distance`. */
interface Deviation {
  signal: PortionSignal;
  size: number;
}
function deviationsAt(
  portion: PortionCase,
  references: PortionAssessment["references"],
  servings: number,
): Deviation[] {
  const checks: [
    PortionSignal,
    PortionSignal,
    number,
    number,
    Pick<ReferenceRange, "low" | "high">,
  ][] = [];
  const kcal = kcalPerServing(portion.energy, servings);
  const energy = expectedKcal(portion, references);
  if (energy) checks.push(["lite energi", "mye energi", kcal, kcal, energy]);
  const weight = portion.typicalGrams ?? references.cookedGrams[portion.mealPart];
  // Hele det anslåtte spennet må ligge utenfor. Et usikkert utbytte skal ikke alene gi et signal.
  if (weight && portion.cookedGrams)
    checks.push([
      "lite mat",
      "mye mat",
      portion.cookedGrams.low / servings,
      portion.cookedGrams.high / servings,
      weight,
    ]);
  return checks.flatMap(([little, much, low, high, range]) => [
    ...(high < range.low ? [{ signal: little, size: distance(high, range.low) }] : []),
    ...(low > range.high ? [{ signal: much, size: distance(low, range.high) }] : []),
  ]);
}

/** Kontrollen: hva som er uvanlig ved porsjonen. Et signal betyr «se på den», aldri at den er feil. */
export const portionSignals = (
  portion: PortionCase,
  references: PortionAssessment["references"],
  servings: number = portion.servings,
): PortionSignal[] => deviationsAt(portion, references, servings).map(({ signal }) => signal);

/** `accepted`: ikke noe antall går klar av alle grensene, så avviket må få en begrunnelse. */
export interface SuggestedServings {
  servings: number;
  accepted: PortionSignal[];
}
const isTooMuch = (signal: PortionSignal) => signal.startsWith("mye");

/**
 * Det koden ville foreslått uten faglig vurdering. Kildens antall står når det ikke gir noe signal, ellers velges det
 * nærmeste som ikke gjør det. Finnes det ikke, gjelder de øvre grensene, og porsjonen kommer så nær de nedre som det går:
 * en vannrik rett får være energifattig, og en energitett får være liten.
 */
export function suggestedServings(
  portion: PortionCase,
  references: PortionAssessment["references"],
): SuggestedServings | undefined {
  const possible = COUNTS.map((servings) => {
    const deviations = deviationsAt(portion, references, servings);
    return {
      servings,
      accepted: deviations.map(({ signal }) => signal),
      shortfall: deviations.reduce((sum, { size }) => sum + size, 0),
    };
  }).filter(({ accepted }) => !accepted.some(isTooMuch));
  const least = Math.min(...possible.map(({ shortfall }) => shortfall));
  const candidates = possible.filter(({ shortfall }) => shortfall === least);
  const servings = nearest(
    candidates.map((candidate) => candidate.servings),
    (count) => distance(count, portion.servings),
  );
  const chosen = candidates.find((candidate) => candidate.servings === servings);
  return chosen && { servings: chosen.servings, accepted: chosen.accepted };
}

/**
 * Personlig porsjon som en andel av standardporsjonen: den som vil ha 720 kcal til middag, får 1,2 standardporsjoner av
 * alt i måltidet, også tilbehøret. I dag regnes målet mot hver rett for seg.
 */
export const personalFactor = (
  targetKcal: number,
  { reference }: Pick<ReferenceRange, "reference">,
) => targetKcal / reference;
