import { ENVIRONMENT_SUBSCORE_WEIGHTS, environmentMappings } from "@etisk-mat/scoring";
import {
  INDEX_NUTRIENTS,
  type StudyBasis,
  type StudyDish,
  type StudyIngredient,
  type StudyUnit,
} from "./basis";
import { WORLD_DIET, type ReferenceUnit } from "./world-diet";

/* Revisjonen av miljøskåringen: den fysiske belastningen, sammenligningsgrunnlaget og omregningen til poeng, hver for seg
   (docs/scoring/miljorevisjon/plan.md). Ren logikk uten tilfeldige tall. Brukes ikke av appen. */

export type Ingredients = Readonly<Record<string, StudyIngredient>>;
type Food = Pick<StudyDish, "lines" | "servings" | "cookedGrams">;

/** Sammenligningsgrunnlagene. E er D regnet på måltidet i stedet for retten. */
export const BASES = ["A", "B", "C", "D", "E", "F1", "F2"] as const;
export type Basis = (typeof BASES)[number];
export const BASIS_LABELS: Record<Basis, string> = {
  A: "A: kg råvarer (i dag)",
  B: "B: kg ferdig mat",
  C: "C: energi",
  D: "D: porsjon",
  E: "E: helt måltid",
  F1: "F1: vekt og energi",
  F2: "F2: næringsindeks",
};

/** Det som deles på. Energien er i tusen kcal, vekten i kg. */
export interface Amounts {
  /** Råvarer som spises, uten det miljø ikke er aktuelt for. */
  rawKg: number;
  cookedKg: number;
  megacalories: number;
  servings: number;
  /** Snittet av andelen av dagsbehovet, høyst 100 % per næringsstoff og person. */
  nutrientDays: number;
}

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

export function amountsOf(food: Food, ingredients: Ingredients): Amounts {
  const { lines, servings, cookedGrams } = food;
  const counted = lines.filter((line) => !ingredients[line.ingredientId]!.notApplicable);
  const content = (unit: string) =>
    sum(
      lines.map(
        ({ ingredientId, grams }) =>
          (grams / 100) * (ingredients[ingredientId]!.per100g[unit] ?? 0),
      ),
    );
  const coveredPerPerson = INDEX_NUTRIENTS.map(({ unit, daily }) =>
    Math.min(1, content(unit) / servings / daily),
  );
  return {
    rawKg: sum(counted.map(({ grams }) => grams)) / 1000,
    cookedKg: (cookedGrams ?? sum(lines.map(({ grams }) => grams))) / 1000,
    megacalories: content("kcal") / 1000,
    servings,
    nutrientDays: (sum(coveredPerPerson) / coveredPerPerson.length) * servings,
  };
}

/** Belastningen til hele oppskriften. Avskogingsrisikoen er risikopoeng (100 minus trinnet) × kg. */
export type Burdens = Partial<Record<StudyUnit, number>>;

const burdenPerKg = (unit: StudyUnit, value: number) =>
  unit === "biodiversity_risk" ? 100 - value : value;

/** Mangler en vare et tall, regnes den som snittet av resten av retten, slik appen gjør. */
export function burdensOf(food: Food, ingredients: Ingredients): Burdens {
  const counted = food.lines.filter((line) => !ingredients[line.ingredientId]!.notApplicable);
  const countedKg = sum(counted.map(({ grams }) => grams)) / 1000;
  const units = new Set(
    counted.flatMap((line) => Object.keys(ingredients[line.ingredientId]!.perKg) as StudyUnit[]),
  );
  const burdens: Burdens = {};
  for (const unit of units) {
    let known = 0;
    let knownKg = 0;
    for (const { ingredientId, grams } of counted) {
      const figure = ingredients[ingredientId]!.perKg[unit];
      if (figure === undefined) continue;
      known += burdenPerKg(unit, figure.value) * (grams / 1000);
      knownKg += grams / 1000;
    }
    if (knownKg > 0) burdens[unit] = known * (countedKg / knownKg);
  }
  return burdens;
}

const rawAmount: Record<Exclude<Basis, "F1">, (amounts: Amounts) => number> = {
  A: ({ rawKg }) => rawKg,
  B: ({ cookedKg }) => cookedKg,
  C: ({ megacalories }) => megacalories,
  D: ({ servings }) => servings,
  E: ({ servings }) => servings,
  F2: ({ nutrientDays }) => nutrientDays,
};

export function median(values: readonly number[]): number {
  return percentile(values, 50);
}

export function percentile(values: readonly number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const at = ((sorted.length - 1) * p) / 100;
  const low = Math.floor(at);
  return sorted[low]! + (at - low) * ((sorted[low + 1] ?? sorted[low]!) - sorted[low]!);
}

/** Omregningen fra hver mengde til «kilo mat», slik at medianen av `anchor` er den samme som i A. */
export type Normalizer = (basis: Basis, amounts: Amounts) => number;

export function normalizer(
  anchor: readonly StudyDish[],
  anchorMeals: readonly StudyDish[],
  ingredients: Ingredients,
): Normalizer {
  const perKg = (basis: Exclude<Basis, "F1">, foods: readonly StudyDish[]) =>
    median(
      foods.map((food) => {
        const amounts = amountsOf(food, ingredients);
        return rawAmount[basis](amounts) / amounts.rawKg;
      }),
    );
  const factors = {
    A: 1,
    B: perKg("B", anchor),
    C: perKg("C", anchor),
    D: perKg("D", anchor),
    E: perKg("E", anchorMeals),
    F2: perKg("F2", anchor),
  };
  const equivalentKg: Normalizer = (basis, amounts) =>
    basis === "F1"
      ? (equivalentKg("A", amounts) + equivalentKg("C", amounts)) / 2
      : rawAmount[basis](amounts) / factors[basis];
  return equivalentKg;
}

/** Delskårene i miljøskåren, og enhetene hver av dem regnes av. */
export const SUBSCORES = {
  climate: ["kg_co2e"],
  landUse: ["m2_land"],
  biodiversity: ["biodiversity_risk"],
  water: ["l_water_scarcity"],
  eutrophication: ["g_so2e", "g_po4e"],
  pesticides: ["ctue_ecotox"],
} as const satisfies Record<keyof typeof ENVIRONMENT_SUBSCORE_WEIGHTS, StudyUnit[]>;
export type Subscore = keyof typeof SUBSCORES;
export const SUBSCORE_KEYS = Object.keys(SUBSCORES) as Subscore[];
export const SUBSCORE_LABELS: Record<Subscore, string> = {
  climate: "Klimagassutslipp",
  landUse: "Arealbruk",
  biodiversity: "Avskoging",
  water: "Vannbruk",
  eutrophication: "Forurensning",
  pesticides: "Giftstoffer",
};

/** Poeng for én enhet, fra belastningen per kg. */
export type Transform = (unit: StudyUnit, perKg: number) => number;

const clampScore = (value: number) => Math.min(100, Math.max(0, value));

/** T0: appens egne avbildninger. */
export const today: Transform = (unit, perKg) =>
  unit === "biodiversity_risk"
    ? Math.min(100, Math.max(1, 100 - perKg))
    : environmentMappings[unit](perKg).value;

/** T1: logaritmisk fra 100 ved `low` til 0 ved `high`. */
export const logBetween =
  (limits: Partial<Record<StudyUnit, { low: number; high: number }>>): Transform =>
  (unit, perKg) => {
    const limit = limits[unit];
    if (!limit) return 100 - perKg;
    if (perKg <= limit.low) return 100;
    return clampScore(100 * (1 - Math.log(perKg / limit.low) / Math.log(limit.high / limit.low)));
  };

/** T2: 100 / (1 + v/r). 50 poeng når belastningen er lik referansen. Når aldri helt 0 eller 100. */
export const againstReference =
  (references: Partial<Record<StudyUnit, number>>): Transform =>
  (unit, perKg) => {
    const reference = references[unit];
    return reference === undefined ? 100 - perKg : 100 / (1 + perKg / reference);
  };

export interface EnvironmentResult {
  value: number;
  subscores: Partial<Record<Subscore, number>>;
}

/** Miljøskåren med dagens vekter, fra poengene for hver enhet. Delskårer uten tall holdes utenfor, som i appen. */
function weigh(points: (unit: StudyUnit) => number | undefined): EnvironmentResult {
  const subscores: EnvironmentResult["subscores"] = {};
  let weighted = 0;
  let weights = 0;
  for (const key of SUBSCORE_KEYS) {
    const parts = SUBSCORES[key].flatMap((unit) => points(unit) ?? []);
    if (parts.length === 0) continue;
    const value = sum(parts) / parts.length;
    subscores[key] = value;
    weighted += ENVIRONMENT_SUBSCORE_WEIGHTS[key] * value;
    weights += ENVIRONMENT_SUBSCORE_WEIGHTS[key];
  }
  return { value: Math.max(1, weighted / weights), subscores };
}

/** `kg` er mengden belastningen deles på. */
export const environmentOf = (
  burdens: Burdens,
  kg: number,
  transform: Transform,
): EnvironmentResult =>
  weigh((unit) => {
    const burden = burdens[unit];
    return burden === undefined ? undefined : transform(unit, Number((burden / kg).toFixed(6)));
  });

/** Hva avskogingsrisikoen veies etter. */
export type RiskWeight = "vekt" | "energi" | "areal";

/**
 * Forslaget: belastningen mot det verdens gjennomsnittlige kosthold gir for like mye mat. Mengden er andelen av en dags
 * mat, målt i vekt og energi. Bare linjer med tall for indikatoren teller, både i belastningen og i mengden.
 */
export function againstWorldDiet(
  food: Food,
  ingredients: Ingredients,
  {
    weightShare = 0.5,
    riskBy = "vekt",
    worldBurden = WORLD_DIET.burden,
  }: {
    weightShare?: number;
    riskBy?: RiskWeight;
    worldBurden?: Record<ReferenceUnit, number>;
  } = {},
): EnvironmentResult {
  const lines = food.lines
    .map(({ ingredientId, grams }) => ({ grams, ingredient: ingredients[ingredientId]! }))
    .filter(({ ingredient }) => !ingredient.notApplicable);
  const kcalOf = ({ grams, ingredient }: (typeof lines)[number]) =>
    (grams / 100) * (ingredient.per100g.kcal ?? 0);
  return weigh((unit) => {
    const known = lines.filter(({ ingredient }) => ingredient.perKg[unit]);
    if (known.length === 0) return undefined;
    const figure = ({ ingredient }: (typeof lines)[number]) => ingredient.perKg[unit]!.value;
    if (unit === "biodiversity_risk") {
      const weightOf = (line: (typeof lines)[number]) =>
        riskBy === "vekt"
          ? line.grams
          : riskBy === "energi"
            ? kcalOf(line)
            : line.grams * (line.ingredient.perKg.m2_land?.value ?? 0);
      const weight = sum(known.map(weightOf));
      return weight > 0
        ? sum(known.map((line) => weightOf(line) * figure(line))) / weight
        : undefined;
    }
    const burden = sum(known.map((line) => (line.grams / 1000) * figure(line)));
    const amount =
      (weightShare * sum(known.map(({ grams }) => grams))) / WORLD_DIET.grams +
      ((1 - weightShare) * sum(known.map(kcalOf))) / WORLD_DIET.kcal;
    return amount > 0 ? 100 / (1 + burden / (worldBurden[unit] * amount)) : undefined;
  });
}

/** Den faktiske belastningen som ett tall: snittet av andelen av referansen, med dagens vekter. */
export function burdenIndex(
  burdens: Burdens,
  references: Partial<Record<StudyUnit, number>>,
): number {
  let weighted = 0;
  let weights = 0;
  for (const key of SUBSCORE_KEYS) {
    const parts = SUBSCORES[key].flatMap((unit) => {
      const [burden, reference] = [burdens[unit], references[unit]];
      return burden === undefined || reference === undefined ? [] : [burden / reference];
    });
    if (parts.length === 0) continue;
    weighted += (ENVIRONMENT_SUBSCORE_WEIGHTS[key] * sum(parts)) / parts.length;
    weights += ENVIRONMENT_SUBSCORE_WEIGHTS[key];
  }
  return weighted / weights;
}

/** Hovedrettene på nettstedet, som normaliseringen bygger på, og måltidene de inngår i. */
export function anchorsOf({ dishes, meals }: StudyBasis) {
  const mains = dishes.filter(({ mainDish, onSite }) => mainDish && onSite);
  const mealById = new Map(meals.map((meal) => [meal.id, meal]));
  return { mains, wholeMeals: mains.map((dish) => mealById.get(dish.id) ?? dish) };
}
