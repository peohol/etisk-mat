import { hasServingRole } from "./recipeCategory";
import type { Recipe } from "./recipe";
import {
  dishWeightRange,
  type Meal,
  type MealPart,
  PORTION_REFERENCE,
  PORTION_REFERENCE_VERSION,
  type PortionRange,
  type PortionReference,
  SINGLE_ITEM_MEAL,
  WATER_RICH_SHARE,
} from "./portionReference";
import { type PortionLine, type PortionLineProblemCode, portionLineProblems } from "./portionLines";
import { type PortionSignal, standardSides } from "./recipePortions";

/**
 * Kontrollen av standardporsjonen (ADR 20270101-h4x4): samme regel ved registrering, i agentkøen, i admin og før
 * publisering. Et signal betyr «se på den», aldri at porsjonen er feil. Rene funksjoner; kalleren regner ut energien.
 */

/** Flere standardporsjoner enn dette prøves ikke. Dekker boller, kjeks og dipp. */
const MAX_SERVINGS = 40;

/** Energien i tilbehøret, per person. */
export interface SidesKcal {
  /** Det retten ikke er et måltid uten. */
  needed: number;
  /** Alt standardtilbehøret, også det som bare anbefales. */
  all: number;
}

/** Energien i en oppskrift: det som deles på porsjonene, og det hver person får uansett. */
export interface EnergyBasis {
  sharedKcal: number;
  perPersonKcal: number;
}
export const kcalPerServing = (
  { sharedKcal, perPersonKcal }: EnergyBasis,
  servings: number,
): number => sharedKcal / servings + perPersonKcal;

export const isWithinPortion = (
  value: number,
  { low, high }: Pick<PortionRange, "low" | "high">,
): boolean => value >= low && value <= high;

export interface PortionCase {
  servings: number;
  energy: EnergyBasis;
  /** Ferdig vekt av hele oppskriften, når den kan anslås. */
  cookedGrams?: { low: number; high: number } | undefined;
  /** Den delen av `cookedGrams` hver person får uansett antall (tilbehør med `gramPerServing`). */
  cookedPerPersonGrams?: number | undefined;
  mealPart: MealPart;
  primaryMeal?: Meal | undefined;
  sides?: SidesKcal | undefined;
  /** Vanlig porsjon for denne typen rett. Går foran gruppen retten hører til. */
  typicalGrams?: Pick<PortionRange, "low" | "high"> | undefined;
}

/**
 * Energien vi venter av porsjonen, etter måltidet og hva retten er i det. `null` når energi ikke er et fornuftig mål.
 * Retten skal være et måltid også når det anbefalte tilbehøret tas bort, og ikke for mye når alt er med (ADR 20270101-ws1v).
 */
export function expectedKcal(
  { mealPart, primaryMeal, sides }: Pick<PortionCase, "mealPart" | "primaryMeal" | "sides">,
  { meals, mainPartShare }: PortionReference = PORTION_REFERENCE,
): PortionRange | null {
  const meal = primaryMeal && meals[primaryMeal];
  if (!meal || mealPart === "tilbehor") return null;
  // En forrett til middag er ikke en liten middag.
  if (mealPart === "annet" && primaryMeal !== SINGLE_ITEM_MEAL) return null;
  if (mealPart !== "trenger_tilbehor") return meal;
  if (sides?.needed && sides.needed < meal.low)
    return {
      low: meal.low - sides.needed,
      reference: meal.reference - sides.all,
      high: meal.high - sides.all,
    };
  return {
    low: meal.low * mainPartShare.low,
    reference: meal.reference * mainPartShare.reference,
    high: meal.high * mainPartShare.high,
  };
}

/** Ferdig vekt per porsjon. Tilbehør regnet per person følger antallet, som energien. */
export function cookedGramsPerServing(
  { cookedGrams, cookedPerPersonGrams = 0, servings: current }: PortionCase,
  servings: number,
): { low: number; high: number } | undefined {
  const perServing = (total: number) =>
    (total - cookedPerPersonGrams * current) / servings + cookedPerPersonGrams;
  return cookedGrams && { low: perServing(cookedGrams.low), high: perServing(cookedGrams.high) };
}

function lowestKcal(
  portion: PortionCase,
  reference: PortionReference,
  energy: PortionRange,
  servings: number,
): number {
  const usual = reference.cookedGrams.selvstendig?.reference;
  const cooked = cookedGramsPerServing(portion, servings);
  const isWaterRich =
    portion.mealPart === "selvstendig" &&
    cooked !== undefined &&
    usual !== undefined &&
    (cooked.low + cooked.high) / 2 >= usual;
  return isWaterRich ? energy.low * WATER_RICH_SHARE : energy.low;
}

/** Hva som er uvanlig ved porsjonen. */
export function portionSignals(
  portion: PortionCase,
  reference: PortionReference = PORTION_REFERENCE,
  servings: number = portion.servings,
): PortionSignal[] {
  const signals: PortionSignal[] = [];
  const kcal = kcalPerServing(portion.energy, servings);
  const energy = expectedKcal(portion, reference);
  if (energy && kcal < lowestKcal(portion, reference, energy, servings))
    signals.push("lite energi");
  if (energy && kcal > energy.high) signals.push("mye energi");
  const weight = portion.typicalGrams ?? reference.cookedGrams[portion.mealPart];
  const cooked = cookedGramsPerServing(portion, servings);
  if (weight && cooked) {
    // Hele det anslåtte spennet må ligge utenfor. Et usikkert utbytte skal ikke alene gi et signal.
    if (cooked.high < weight.low) signals.push("lite mat");
    if (cooked.low > weight.high) signals.push("mye mat");
  }
  return signals;
}

const COUNTS: readonly number[] = Array.from({ length: MAX_SERVINGS }, (_, index) => index + 1);
/** Hvor langt det er fra ett tall til et annet. Dobbelt og halvparten er like langt. */
export const ratioDistance = (a: number, b: number): number => Math.abs(Math.log(a / b));
/** Antallet mellom 1 og 40 som koster minst. Det laveste vinner når to koster det samme. */
export const nearestServings = (
  cost: (count: number) => number,
  counts: readonly number[] = COUNTS,
): number | undefined =>
  counts.reduce<number | undefined>(
    (best, count) => (best === undefined || cost(count) < cost(best) ? count : best),
    undefined,
  );

/** `accepted`: ikke noe antall går klar av alle grensene, så avviket må få en begrunnelse. */
export interface SuggestedServings {
  servings: number;
  accepted: PortionSignal[];
}
const isTooMuch = (signal: PortionSignal) => signal.startsWith("mye");

/**
 * Det koden foreslår før faglig vurdering. Kildens antall står når det ikke gir noe signal, ellers velges det nærmeste som
 * ikke gjør det. Finnes det ikke, gjelder de øvre grensene, med færrest mulig avvik under de nedre: en vannrik rett får
 * være energifattig, og en energitett får være liten. `from` er kildens antall når `portion` er regnet for et annet.
 */
export function suggestedServings(
  portion: PortionCase,
  reference: PortionReference = PORTION_REFERENCE,
  from: number = portion.servings,
): SuggestedServings | undefined {
  const all = [...new Set([...COUNTS, from])].map((count) => ({
    servings: count,
    accepted: portionSignals(portion, reference, count),
  }));
  const possible = all.filter(({ accepted }) => !accepted.some(isTooMuch));
  const fewest = Math.min(...possible.map(({ accepted }) => accepted.length));
  const candidates = possible.filter(({ accepted }) => accepted.length === fewest);
  const servings = nearestServings(
    (count) => ratioDistance(count, from),
    candidates.map((candidate) => candidate.servings),
  );
  return candidates.find((candidate) => candidate.servings === servings);
}

/**
 * Tilbehør, forretter, dessert og snacks er ikke måltidet målet gjelder, men følger størrelsen på det: et mål som en vanlig
 * middag gir uendret porsjon. Ellers ville mål 600 gitt tre stykker bananbrød.
 */
const USUAL_TARGET_MEAL: Meal = "middag";
/** Et lavt mål gjør aldri slike porsjoner mindre enn halvparten. */
const SMALLEST_PART = 0.5;
/** Så mange ganger den høyeste vanlige vekten kan en porsjon veie når målet er høyt. En stoppregel, ikke et råd. */
const MAX_WEIGHT_SHARE = 1.5;
/** Høyeste skalering når vi ikke vet hva porsjonen veier. */
const MAX_FACTOR_WITHOUT_WEIGHT = 2;

/** Det som trengs for å regne om et kcal-mål til en porsjon av retten. */
export interface PersonalPortion {
  /** Hva målet gjelder: bare retten, retten med tilbehøret, eller et måltid der resten er ukjent. */
  covers: "retten" | "retten_og_tilbehoret" | "del_av_maltidet";
  /** Målet som gir oppskriftens egen porsjon. */
  mealKcal: number;
  minFactor?: number;
  /** Større enn dette blir porsjonen for mye mat. */
  maxFactor: number;
}

/** Høyeste skalering før porsjonen blir for mye mat. Oppskriftens egen porsjon gjøres aldri mindre av den. */
function highestFactor(portion: PortionCase, reference: PortionReference): number {
  const usual = portion.typicalGrams ?? reference.cookedGrams[portion.mealPart];
  const cooked = cookedGramsPerServing(portion, portion.servings);
  if (!usual || !cooked) return MAX_FACTOR_WITHOUT_WEIGHT;
  return Math.max(1, (usual.high * MAX_WEIGHT_SHARE) / ((cooked.low + cooked.high) / 2));
}

/** Kcal-målet gjelder måltidet, ikke hver rett. Er hele måltidet kjent, treffer det målet. */
export function personalPortion(
  portion: PortionCase,
  reference: PortionReference = PORTION_REFERENCE,
): PersonalPortion | null {
  const { mealPart, primaryMeal = USUAL_TARGET_MEAL, sides } = portion;
  const own = kcalPerServing(portion.energy, portion.servings);
  const maxFactor = highestFactor(portion, reference);
  if (mealPart === "selvstendig")
    return own > 0 ? { covers: "retten", mealKcal: own, maxFactor } : null;
  if (mealPart === "trenger_tilbehor" && sides?.all)
    return { covers: "retten_og_tilbehoret", mealKcal: own + sides.all, maxFactor };
  const isMain = mealPart === "trenger_tilbehor";
  const meal = reference.meals[isMain ? primaryMeal : USUAL_TARGET_MEAL];
  if (!meal) return null;
  return {
    covers: "del_av_maltidet",
    mealKcal: meal.reference,
    ...(isMain ? {} : { minFactor: SMALLEST_PART }),
    maxFactor,
  };
}

/** Grunnlaget når det ikke er vurdert hva retten er i måltidet: målet gjelder retten alene. */
export const personalPortionOfUnknown = (kcal: number): PersonalPortion => ({
  covers: "retten",
  mealKcal: kcal,
  maxFactor: MAX_FACTOR_WITHOUT_WEIGHT,
});

/** Hvor mye større enn oppskriftens egen porsjonen blir. 1 uten mål, eller når retten mangler grunnlag. */
export function personalPortionFactor(
  targetKcal: number | null | undefined,
  portion: PersonalPortion | null,
): number {
  if (!targetKcal || !(targetKcal > 0) || !Number.isFinite(targetKcal) || !portion) return 1;
  const { mealKcal, minFactor = 0, maxFactor } = portion;
  return Math.min(Math.max(targetKcal / mealKcal, minFactor), maxFactor);
}

type ClassifiedRecipe = Pick<Recipe, "categories" | "portions">;
const hasRole = ({ categories }: ClassifiedRecipe, role: string): boolean =>
  categories?.servingRoles.some((id) => id === role) === true;
export const isMainDish = (recipe: ClassifiedRecipe): boolean => hasRole(recipe, "hovedrett");

/** Måltidet porsjonen vurderes mot: agentens valg, ellers det av rettens måltider som har høyest referanse. */
export function primaryMealOf({ categories, portions }: ClassifiedRecipe): Meal | undefined {
  if (portions?.review?.primaryMeal) return portions.review.primaryMeal;
  const kcal = (meal: Meal) => PORTION_REFERENCE.meals[meal].reference;
  return [...(categories?.meals ?? [])].sort((a, b) => kcal(b) - kcal(a))[0];
}

/** Hva retten er i hovedmåltidet sitt. `undefined` når en hovedrett ikke er vurdert, eller oppskriften ikke har roller. */
export function mealPartOf(recipe: ClassifiedRecipe): MealPart | undefined {
  if (!hasServingRole(recipe)) return undefined;
  if (!isMainDish(recipe)) return hasRole(recipe, "tilbehor") ? "tilbehor" : "annet";
  const { completeFor } = recipe.portions ?? {};
  const meal = primaryMealOf(recipe);
  if (completeFor === undefined) return undefined;
  return meal !== undefined && completeFor.includes(meal) ? "selvstendig" : "trenger_tilbehor";
}

/** Det kontrollen trenger av beregnede tall. */
export interface PortionEnergy {
  /** `null` når for lite av energien i retten er kjent til å si noe om porsjonen. */
  energy: EnergyBasis | null;
  cookedPerPersonGrams: number;
  sides: SidesKcal;
  lines?: readonly PortionLine[];
}

/** Grunnlaget for å vurdere porsjonen, eller `null` når noe mangler. */
export function portionCaseOf(
  recipe: ClassifiedRecipe & Pick<Recipe, "servings">,
  { energy, cookedPerPersonGrams, sides }: PortionEnergy,
): PortionCase | null {
  const mealPart = mealPartOf(recipe);
  if (mealPart === undefined || energy === null) return null;
  const { review } = recipe.portions ?? {};
  return {
    servings: recipe.servings,
    energy,
    cookedGrams: review?.cookedGrams,
    cookedPerPersonGrams,
    mealPart,
    primaryMeal: primaryMealOf(recipe),
    sides,
    typicalGrams: review?.weighedAs && dishWeightRange(review.weighedAs),
  };
}

export type PortionProblemCode =
  | "not_reviewed"
  | "reference_changed"
  | "complete_for_missing"
  | "served_with_missing"
  | "energy_unknown"
  | PortionLineProblemCode
  | PortionSignal;

export interface PortionProblem {
  code: PortionProblemCode;
  /** Mangler noe som må avgjøres, eller er dette bare noe å se på? */
  blocking: boolean;
  message: string;
}

const SIGNAL_TEXT: Record<PortionSignal, string> = {
  "lite energi": "Porsjonen har mindre energi enn vanlig for måltidet.",
  "mye energi": "Porsjonen har mer energi enn vanlig for måltidet.",
  "lite mat": "Porsjonen veier mindre enn vanlig for denne typen rett.",
  "mye mat": "Porsjonen veier mer enn vanlig for denne typen rett.",
};

/** Alt som gjenstår før standardporsjonen er avgjort. Tom når den er vurdert og i orden. */
export function portionProblems(
  recipe: ClassifiedRecipe & Pick<Recipe, "servings">,
  facts: PortionEnergy,
): PortionProblem[] {
  const problems: PortionProblem[] = [];
  const add = (code: PortionProblemCode, message: string, blocking = true) =>
    problems.push({ code, blocking, message });
  const { review, completeFor, servedWith } = recipe.portions ?? {};
  if (review === undefined) add("not_reviewed", "Antallet porsjoner er ikke vurdert.");
  else if (review.servings !== recipe.servings)
    add(
      "not_reviewed",
      `Vurderingen gjelder ${review.servings} porsjoner, men oppskriften har ${recipe.servings}.`,
    );
  else if (review.reference !== PORTION_REFERENCE_VERSION)
    add("reference_changed", `Vurdert mot ${review.reference}.`, false);
  if (isMainDish(recipe) && completeFor === undefined)
    add("complete_for_missing", "Det er ikke vurdert om hovedretten er et helt måltid.");
  // Alternativene er bytter, så bare standarden sier om noe trengs. Eldre data uten `purpose` er vurdert før skillet fantes.
  if (
    mealPartOf(recipe) === "trenger_tilbehor" &&
    standardSides(servedWith).every(({ purpose }) => purpose === "ernaering")
  )
    add("served_with_missing", "Hovedretten trenger tilbehør, men det er ikke sagt hva.");
  if (facts.energy === null)
    add("energy_unknown", "For lite av energien i retten er kjent til å vurdere porsjonen.", false);
  const portion = portionCaseOf(recipe, facts);
  for (const signal of portion ? portionSignals(portion) : [])
    if (!review?.accepted?.signals.includes(signal)) add(signal, SIGNAL_TEXT[signal]);
  for (const { code, message } of portionLineProblems(facts.lines ?? [], recipe.servings))
    add(code, message, false);
  return problems;
}
