import { z } from "zod";
import type { MealComponent } from "./foodGroup";
import { recipeCategoryIds } from "./recipeCategory";

/**
 * Hva en vanlig porsjon er, for voksne (ADR 20270101-h4x4, docs/scoring/portion-reference-1.0.0.md). Vedtatt av repo-eier
 * 31.12.2026. Tallene er et sammenligningsgrunnlag, ikke kostråd: utenfor betyr «se på den», aldri «rett den». Endres bare
 * med ny versjon.
 */
export const PORTION_REFERENCE_VERSION = "portion-reference@1.0.0";

export const Meal = z.enum(recipeCategoryIds("meals"));
export type Meal = z.infer<typeof Meal>;

/** Laveste, vanlige og høyeste verdi. */
export interface PortionRange {
  low: number;
  reference: number;
  high: number;
}

/** Hva retten er i måltidet, uavhengig av hvor sunn den er. */
export const MEAL_PARTS = {
  selvstendig: "Et helt måltid alene",
  trenger_tilbehor: "Hoveddelen av et måltid, men trenger noe ved siden av",
  tilbehor: "Spises sammen med noe annet",
  annet: "Ikke en del av et hovedmåltid, som dessert, snacks og kaffebakst",
} as const;
export type MealPart = keyof typeof MEAL_PARTS;

export interface PortionReference {
  /** kcal for hele måltidet. */
  meals: Readonly<Partial<Record<Meal, PortionRange>>>;
  /** Hoveddelens andel av energien i måltidet når vi ikke kjenner tilbehøret, i [0, 1]. */
  mainPartShare: PortionRange;
  /** Gram ferdig mat per person, etter hva retten er i måltidet. */
  cookedGrams: Readonly<Partial<Record<MealPart, PortionRange>>>;
}

export const PORTION_REFERENCE = {
  meals: {
    frokost: { low: 250, reference: 400, high: 550 },
    lunsj: { low: 350, reference: 500, high: 700 },
    middag: { low: 400, reference: 600, high: 800 },
    kveldsmat: { low: 150, reference: 250, high: 450 },
    mellommaltid: { low: 100, reference: 200, high: 350 },
  },
  mainPartShare: { low: 0.45, reference: 0.55, high: 0.7 },
  cookedGrams: {
    selvstendig: { low: 300, reference: 450, high: 600 },
    trenger_tilbehor: { low: 150, reference: 300, high: 450 },
    tilbehor: { low: 25, reference: 150, high: 200 },
    annet: { low: 40, reference: 100, high: 350 },
  },
} as const satisfies PortionReference;

/**
 * Mest av én råvare som er vanlig per porsjon, i spiselige gram før tilberedning: omtrent 1,5 ganger en vanlig porsjon.
 * Mer enn det tyder på feil mengde eller feil antall. Den første raden som passer, gjelder.
 */
export const INGREDIENT_LIMITS: readonly {
  label: string;
  grams: number;
  matches: (food: { name: string; category: string }) => boolean;
}[] = [
  {
    label: "tørr pasta",
    grams: 110,
    matches: ({ name }) => /pasta(?!saus)|spagh?etti|makaroni|nud(?:el|ler)/iu.test(name),
  },
  { label: "tørr ris", grams: 85, matches: ({ name }) => /^\p{L}*ris(?!\p{L})/iu.test(name) },
  {
    label: "rå laks",
    grams: 260,
    matches: ({ name, category }) =>
      category === "fisk_skalldyr" && /laks|ørret|makrell/iu.test(name),
  },
  { label: "rå fisk", grams: 400, matches: ({ category }) => category === "fisk_skalldyr" },
  { label: "rått kjøtt", grams: 300, matches: ({ category }) => category === "kjøtt" },
];

/** Vannrik mat: et helt måltid som veier minst det vanlige, godtas ned til denne delen av nedre energigrense. */
export const WATER_RICH_SHARE = 0.85;

/** Et måltid som gjerne er én enkelt ting, så en bolle eller en neve nøtter kan måles mot hele måltidet. */
export const SINGLE_ITEM_MEAL: Meal = "mellommaltid";

/** Så mye lettere eller tyngre enn den vanlige vekten for typen rett godtas porsjonen. */
const DISH_WEIGHT_MARGIN = 0.5;

/**
 * Vanlig vekt av én ferdig porsjon, etter type rett. Fra Matvaretabellens porsjoner, og Helsedirektoratets porsjon for
 * grønnsaker. En rett kan bestå av flere («omelett» og «brødskive»). Kunnskap eier tabellen, og en ny type er én linje.
 */
export const DISH_WEIGHTS = {
  suppe: { label: "suppe", grams: 350 },
  gryte: { label: "gryte", grams: 300 },
  lapskaus: { label: "lapskaus", grams: 450 },
  pastarett: { label: "pastarett eller lasagne", grams: 300 },
  fiskegrateng: { label: "fiskegrateng", grams: 275 },
  grot: { label: "grøt", grams: 350 },
  omelett: { label: "omelett", grams: 125 },
  stekt_kjott: { label: "stekt kjøtt, kylling, laks eller kjøttkaker", grams: 150 },
  hvit_fisk: { label: "hvit fisk", grams: 200 },
  potetmos: { label: "potetmos", grams: 200 },
  salat: { label: "salat eller pommes frites", grams: 135 },
  gronnsaker: { label: "grønnsaker som tilbehør", grams: 100 },
  brodskive: { label: "brødskive", grams: 40 },
  pitabrod: { label: "pitabrød", grams: 75 },
  saus: { label: "saus", grams: 75 },
  dressing: { label: "dressing", grams: 25 },
  dessert: { label: "mousse eller pudding", grams: 140 },
  is: { label: "is", grams: 95 },
  kake: { label: "kakestykke", grams: 80 },
} as const satisfies Record<string, { label: string; grams: number }>;
export type DishWeightId = keyof typeof DISH_WEIGHTS;
export const DishWeightId = z.enum(Object.keys(DISH_WEIGHTS) as [DishWeightId, ...DishWeightId[]]);

/** Vanlig vekt når retten består av disse delene. */
export function dishWeightRange(parts: readonly DishWeightId[]): PortionRange | undefined {
  if (parts.length === 0) return undefined;
  const reference = parts.reduce((sum, part) => sum + DISH_WEIGHTS[part].grams, 0);
  return {
    low: reference * (1 - DISH_WEIGHT_MARGIN),
    reference,
    high: reference * (1 + DISH_WEIGHT_MARGIN),
  };
}

export interface MealSide {
  label: string;
  /** Én vanlig porsjon, slik den spises. */
  grams: number;
  /** Matvaren i Matvaretabellen som energien regnes ut fra når porsjonen kontrolleres (`servedWithKcal`). */
  foodId: string;
  /** Delen av måltidet tilbehøret fyller. Utelatt når det ikke fyller noen. */
  component?: MealComponent;
  /** Ingrediensen og grammene én porsjon lages av. Utelatt når tilbehøret ikke er én bestemt vare og derfor ikke kan regnes med. */
  madeOf?: { ingredientId: string; grams: number };
}

/** Det en hovedrett vanligvis spises med, når det ikke står i ingredienslisten. Et nytt tilbehør er én rad her og en ny henting. */
export const MEAL_SIDES = {
  ris: {
    label: "ris",
    grams: 160,
    foodId: "05.289",
    component: "mettende",
    madeOf: { ingredientId: "ing-kokt-ris", grams: 55 },
  },
  poteter: {
    label: "poteter",
    grams: 170,
    foodId: "06.262",
    component: "mettende",
    madeOf: { ingredientId: "ing-mvt-potet", grams: 170 },
  },
  brod: {
    label: "brød",
    grams: 80,
    foodId: "05.342",
    component: "mettende",
    madeOf: { ingredientId: "ing-mvt-loff", grams: 80 },
  },
  pasta: {
    label: "pasta",
    grams: 195,
    foodId: "05.130",
    component: "mettende",
    madeOf: { ingredientId: "ing-pasta", grams: 75 },
  },
  pitabrod: {
    label: "pitabrød",
    grams: 75,
    foodId: "05.188",
    component: "mettende",
    madeOf: { ingredientId: "ing-mvt-pitabrod", grams: 75 },
  },
  gulrot: {
    label: "revet gulrot",
    grams: 100,
    foodId: "06.036",
    component: "gronnsaker",
    madeOf: { ingredientId: "ing-mvt-gulrot", grams: 100 },
  },
  kal: {
    label: "revet kål",
    grams: 100,
    foodId: "06.037",
    component: "gronnsaker",
    madeOf: { ingredientId: "ing-mvt-hodekal", grams: 100 },
  },
  brokkoli: {
    label: "brokkoli",
    grams: 100,
    foodId: "06.748",
    component: "gronnsaker",
    madeOf: { ingredientId: "ing-mvt-brokkoli", grams: 100 },
  },
  erter: {
    label: "erter",
    grams: 100,
    foodId: "06.027",
    component: "gronnsaker",
    madeOf: { ingredientId: "ing-frosne-erter", grams: 100 },
  },
  spinat: {
    label: "spinat",
    grams: 100,
    foodId: "06.064",
    component: "gronnsaker",
    madeOf: { ingredientId: "ing-spinat", grams: 100 },
  },
  agurk: {
    label: "agurk",
    grams: 100,
    foodId: "06.010",
    component: "gronnsaker",
    madeOf: { ingredientId: "ing-mvt-agurk", grams: 100 },
  },
  tomat: {
    label: "tomat",
    grams: 100,
    foodId: "06.754",
    component: "gronnsaker",
    madeOf: { ingredientId: "ing-mvt-tomat", grams: 100 },
  },
  salat: {
    label: "salat",
    grams: 100,
    foodId: "06.058",
    component: "gronnsaker",
    madeOf: { ingredientId: "ing-salat", grams: 100 },
  },
  gronnsaker: {
    label: "salat eller andre grønnsaker",
    grams: 100,
    foodId: "06.036",
    component: "gronnsaker",
  },
  frukt: { label: "frukt", grams: 125, foodId: "06.757", component: "gronnsaker" },
  sott_palegg: { label: "sirup, syltetøy eller bær", grams: 30, foodId: "09.015" },
} as const satisfies Record<string, MealSide>;
export type MealSideId = keyof typeof MEAL_SIDES;
export const MealSideId = z.enum(Object.keys(MEAL_SIDES) as [MealSideId, ...MealSideId[]]);
