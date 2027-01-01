import { type FoodGroup, type MealComponent, mealComponents } from "./foodGroup";
import { type Meal, MEAL_SIDES, type MealSide, type MealSideId } from "./portionReference";
import type { Recipe, RecipeIngredient } from "./recipe";
import {
  type RecipePortions,
  type ServedWith,
  sideComponent,
  sidePurpose,
  standardSides,
} from "./recipePortions";
import { gramsForServings } from "./standardPortion";

/**
 * Et helt måltid: delene en rett har, og tilbehøret som fyller på (docs/plans/hele-maltider.md). Ukjent er ikke «mangler»:
 * en del er `undefined` når en linje vi ikke kan regne på, kan avgjøre svaret. Rene funksjoner.
 */

/** Så mye av hver del er nok, per person. */
export const MEAL_COMPONENT_MINIMUM = {
  mettendeKcal: 90,
  proteinEnergyShare: 0.1,
  gronnsakerGrams: 75,
} as const;

const KCAL_PER_GRAM_PROTEIN = 4;

/** Én ingrediens i måltidet, med mengdene én person får. Utelatt betyr at tallet er ukjent. */
export interface MealLine {
  group: FoodGroup | undefined;
  grams?: number | undefined;
  kcal?: number | undefined;
  proteinGrams?: number | undefined;
}

export type MealComponents = Readonly<Record<MealComponent, boolean | undefined>>;

/** Har linjene i gruppen nok til sammen? En ukjent mengde, eller en linje uten gruppe som kan tippe svaret, gir ukjent. */
function reaches(
  lines: readonly MealLine[],
  group: MealComponent,
  amountOf: (line: MealLine) => number | undefined,
  minimum: number,
): boolean | undefined {
  let known = 0;
  let possible = 0;
  for (const line of lines) {
    if (line.group !== undefined && line.group !== group) continue;
    const amount = amountOf(line);
    possible += amount ?? Infinity;
    if (line.group === group) known += amount ?? 0;
  }
  if (known >= minimum) return true;
  return possible >= minimum ? undefined : false;
}

const KCAL_PER_GRAM_FAT = 9;
/** Salt, pepper og annet uten mengde betyr ikke noe for energien. Alt annet uten mengde kan bety hva som helst. */
const mostWithoutWeight = ({ group }: MealLine): number => (group === "ingen" ? 0 : Infinity);

/**
 * Proteinet regnes av hele måltidet, ikke bare av proteinkilden. Mangler et tall, regnes laveste og høyeste mulige andel,
 * og svaret er ukjent når grensen ligger mellom dem.
 */
function hasProtein(lines: readonly MealLine[], energyIsKnown: boolean): boolean | undefined {
  if (!lines.some(({ group }) => group === "protein"))
    return lines.some(({ group }) => group === undefined) ? undefined : false;
  let [kcal, mostKcal, protein, mostProtein] = [0, 0, 0, 0];
  for (const line of lines) {
    const { grams = mostWithoutWeight(line) } = line;
    kcal += line.kcal ?? 0;
    mostKcal += line.kcal ?? grams * KCAL_PER_GRAM_FAT;
    protein += line.proteinGrams ?? 0;
    mostProtein +=
      line.proteinGrams ??
      (line.kcal === undefined
        ? grams
        : Math.min(line.grams ?? Infinity, line.kcal / KCAL_PER_GRAM_PROTEIN));
  }
  if (!energyIsKnown || kcal === 0) return undefined;
  const { proteinEnergyShare } = MEAL_COMPONENT_MINIMUM;
  if ((protein * KCAL_PER_GRAM_PROTEIN) / mostKcal >= proteinEnergyShare) return true;
  return (mostProtein * KCAL_PER_GRAM_PROTEIN) / kcal < proteinEnergyShare ? false : undefined;
}

/** Delene linjene gir til sammen. `energyIsKnown` er usann når for lite av energien er kjent til å vises. */
export function mealComponentsOf(
  lines: readonly MealLine[],
  energyIsKnown: boolean,
): MealComponents {
  const { mettendeKcal, gronnsakerGrams } = MEAL_COMPONENT_MINIMUM;
  return {
    mettende: reaches(lines, "mettende", ({ kcal }) => kcal, mettendeKcal),
    protein: hasProtein(lines, energyIsKnown),
    gronnsaker: reaches(lines, "gronnsaker", ({ grams }) => grams, gronnsakerGrams),
  };
}

export const missingComponents = (components: MealComponents): MealComponent[] =>
  mealComponents.filter((component) => components[component] === false);

/** Tilbehør som er én bestemt vare, så det kan regnes med. */
export interface MealAddition {
  side: MealSideId;
  label: string;
  component: MealComponent;
  ingredientId: string;
  /** Gram av ingrediensen per person. */
  grams: number;
  /** Trengs for at retten skal bli et måltid. Ellers er det et forslag brukeren kan ta bort. */
  needed: boolean;
}

function additionOf(served: ServedWith): MealAddition | undefined {
  const { side, grams } = served;
  const { label, grams: portion, component, madeOf }: MealSide = MEAL_SIDES[side];
  if (madeOf === undefined || component === undefined) return undefined;
  return {
    side,
    label,
    component,
    ingredientId: madeOf.ingredientId,
    grams: (madeOf.grams * (grams ?? portion)) / portion,
    needed: sidePurpose(served) === "servering",
  };
}

/**
 * Standardtilbehøret som gjør retten til et helt måltid, eller `undefined` når det ikke er vurdert hvordan den serveres. Serveres
 * retten alene til måltidet, gjenstår bare forslagene.
 */
export function mealAdditions(
  { completeFor, servedWith }: Pick<RecipePortions, "completeFor" | "servedWith"> = {},
  meal: Meal,
): MealAddition[] | undefined {
  if (completeFor === undefined) return undefined;
  const additions = standardSides(servedWith).flatMap((served) => additionOf(served) ?? []);
  return completeFor.includes(meal) ? additions.filter(({ needed }) => !needed) : additions;
}

/**
 * Retten med tilbehøret som egne linjer, så pris, næring, klima, skårer og allergener regnes av hele måltidet med de
 * vanlige formlene, aldri som gjennomsnittet av to ferdige tall.
 */
export function withAdditions(recipe: Recipe, additions: readonly MealAddition[]): Recipe {
  if (additions.length === 0) return recipe;
  const lines = additions.map(({ ingredientId, grams }): RecipeIngredient => {
    const quantity = gramsForServings(grams, recipe.servings);
    return {
      ingredientId,
      displayQuantity: quantity,
      displayUnit: "g",
      canonicalQuantity: quantity,
      canonicalUnit: "g",
      gramPerServing: grams,
      optional: false,
    };
  });
  const { servedWith = [], ...portions } = recipe.portions ?? { source: {} };
  // Alternativene til det som er lagt til, er heller ikke tilbehør lenger.
  const filled = new Set<MealComponent | undefined>(additions.map(({ component }) => component));
  const rest = servedWith.filter(({ side }) => !filled.has(sideComponent(side)));
  return {
    ...recipe,
    ingredients: [...recipe.ingredients, ...lines],
    portions: { ...portions, ...(rest.length > 0 ? { servedWith: rest } : {}) },
  };
}
