import { z } from "zod";
import { Id, IsoDate, Uuid } from "./common";
import { MealSideId } from "./portionReference";
import { recipeCategoryIds } from "./recipeCategory";

/**
 * Måltidskalenderen (docs/plans/maltidsplanlegging-teknisk.md). Det som er planlagt og det som er laget, er to
 * forskjellige ting: planen kan endres fritt, mens en laget rett står til registreringen angres.
 */

export const MealId = z.enum(recipeCategoryIds("meals"));
export type MealId = z.infer<typeof MealId>;

/** Måltidet en rett planlegges til når brukeren ikke har valgt noe annet. */
export const DEFAULT_MEAL: MealId = "middag";

/** Så mange porsjoner kan lages om gangen. */
export const MAX_SERVINGS = 50;
const Made = z.number().int().min(1).max(MAX_SERVINGS);
const Eaten = z.number().int().min(0).max(MAX_SERVINGS);

/** Noen av restene, lagt på en senere dag. */
export const LeftoverMeal = z.object({ date: IsoDate, servings: Made });
export type LeftoverMeal = z.infer<typeof LeftoverMeal>;

/**
 * Porsjonene til én rett. Før den er laget, er det planen, og etterpå det som faktisk ble laget og spist. Null er
 * ukjent, aldri 0. Antall rester regnes ut (`mealPortions.ts`) og lagres ikke.
 */
export const Portions = z.object({
  servings: Made.nullable(),
  /** Porsjonene som spises den dagen retten lages. */
  eating: Eaten.nullable(),
  /** Restene som er lagt på en dag og ikke er spist, tidligste først. */
  leftovers: z.array(LeftoverMeal),
});
export type Portions = z.infer<typeof Portions>;

/** Hvor krevende brukeren syntes retten var. */
export const Difficulty = z.enum(["easy", "medium", "hard"]);
export type Difficulty = z.infer<typeof Difficulty>;

/**
 * Det brukeren selv noterer etter matlagingen, hvis de har valgt å føre statistikk. Privat, og påvirker aldri skårene
 * eller stjernene på oppskriftssiden. Null er ikke notert.
 */
export const DishFeedback = z.object({
  /** Tiden det tok, i minutter. */
  minutes: z.number().int().min(1).max(1440).nullable(),
  difficulty: Difficulty.nullable(),
  /** Hvor god maten ble, 1–5. */
  taste: z.number().int().min(1).max(5).nullable(),
});
export type DishFeedback = z.infer<typeof DishFeedback>;

export const NO_FEEDBACK: DishFeedback = { minutes: null, difficulty: null, taste: null };

export const hasFeedback = ({ minutes, difficulty, taste }: DishFeedback): boolean =>
  minutes !== null || difficulty !== null || taste !== null;

/** `version` er ny for hver lagring, så et gammelt skjermbilde ikke overskriver et nyere notat. */
export const SavedFeedback = DishFeedback.extend({ version: Uuid });
export type SavedFeedback = z.infer<typeof SavedFeedback>;

/** Skiller notatene fra hverandre: nytt for hver matlaging og hver lagring, og når notatet er tømt. */
export const feedbackKey = (cookedId: string, saved: SavedFeedback | null): string =>
  `${cookedId}:${saved?.version ?? ""}`;

/** Tilbehøret brukeren har valgt til en rett. Null er rettens standard, og en tom liste er uten (`chosenAdditions`). */
export const ChosenSides = z.array(MealSideId).max(10).nullable();
export type ChosenSides = z.infer<typeof ChosenSides>;

const Registration = z.object({ id: Uuid, on: IsoDate });

export const PlannedDish = z.object({
  id: Uuid,
  date: IsoDate,
  meal: MealId,
  recipeId: Id,
  /** En låst rett blir liggende til den låses opp, også når en annen rett bytter dag. */
  locked: z.boolean(),
  /** Registreringen av at retten er laget, og dagen det skjedde. Null når den bare er planlagt. */
  cooked: Registration.extend({
    /** Porsjonene som er spist eller kastet en senere dag. */
    used: z.number().int().min(0),
    feedback: SavedFeedback.nullable(),
  }).nullable(),
  portions: Portions,
  /** Slik det er lagret (`ChosenSides`). Et tilbehør som er tatt ut av appen siden, skal ikke stoppe kalenderen. */
  sides: z.array(z.string()).nullable(),
  /** Satt når måltidet er rester av en annen planlagt rett. Da er `portions.eating` det som skal spises. */
  leftoversOf: z
    .object({
      dishId: Uuid,
      /** Dagen retten er planlagt, og registreringen når den er laget. */
      date: IsoDate,
      cooked: Registration.nullable(),
      /** Registreringen av at restene er spist. */
      eaten: Registration.nullable(),
    })
    .nullable(),
});
export type PlannedDish = z.infer<typeof PlannedDish>;

/**
 * Retten slik brukeren så den. Alle endringer sier dette, så et gammelt skjermbilde aldri endrer en rett som er flyttet
 * eller byttet ut i mellomtiden.
 */
export const SeenDish = PlannedDish.pick({ id: true, date: true, recipeId: true });
export type SeenDish = z.infer<typeof SeenDish>;

/** Én rett som skifter dag. `from` og `recipeId` er det brukeren så. */
export const DishMove = z.object({ id: Uuid, recipeId: Id, from: IsoDate, to: IsoDate });
export type DishMove = z.infer<typeof DishMove>;

/** Det som flyttes samlet: én rett, eller to som bytter dag. */
export const DishMoves = z.array(DishMove).min(1).max(2);

/** Det som fulgte med en registrering. Tomt når ingenting ble flyttet. */
export const MovedDishes = z.array(DishMove).max(2);

/** Flyttingen som angrer denne. */
export const reversedMoves = (moves: readonly DishMove[]): DishMove[] =>
  moves.map(({ from, to, ...dish }) => ({ ...dish, from: to, to: from }));

export const moveTo = ({ id, recipeId, date }: SeenDish, to: IsoDate): DishMove => ({
  id,
  recipeId,
  from: date,
  to,
});

export const swapDays = (a: SeenDish, b: SeenDish): DishMove[] => [
  moveTo(a, b.date),
  moveTo(b, a.date),
];

export type DayDish = Omit<PlannedDish, "portions" | "sides">;

/** En laget rett er historikk, en låst rett skal ligge, og rester følger retten de kommer fra. */
export const canRearrange = (dish: DayDish): boolean =>
  !dish.locked && !dish.cooked && !dish.leftoversOf;

/**
 * Retten brukeren kan bytte dag med: den eneste til samme måltid den dagen. Er det flere, vet vi ikke hvilken som
 * skal vike.
 */
export function swapPartner<Dish extends DayDish>(
  dish: DayDish,
  ofTheDay: readonly Dish[],
): Dish | null {
  if (dish.leftoversOf) return null;
  const [other, ...more] = ofTheDay.filter(({ id, meal }) => id !== dish.id && meal === dish.meal);
  if (!other || more.length > 0 || !canRearrange(other)) return null;
  return other.recipeId === dish.recipeId ? null : other;
}

/**
 * Når en rett lages før den var planlagt, flyttes den til dagen den lages, og bytter plass med retten som lå der.
 * Tomt når ingenting skal flyttes.
 */
export function movesWhenCooked(
  dish: DayDish,
  cookedOn: IsoDate,
  ofTheDay: readonly DayDish[],
): DishMove[] {
  if (dish.date <= cookedOn || !canRearrange(dish)) return [];
  if (ofTheDay.some(({ meal, recipeId }) => meal === dish.meal && recipeId === dish.recipeId)) {
    return [];
  }
  const other = swapPartner(dish, ofTheDay);
  return other ? swapDays(dish, other) : [moveTo(dish, cookedOn)];
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const addDays = (date: IsoDate, days: number): IsoDate =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

export const datesFrom = (first: IsoDate, count: number): IsoDate[] =>
  Array.from({ length: count }, (_, day) => addDays(first, day));

/** Så langt frem går det an å planlegge. */
export const MAX_DAYS_AHEAD = 365;

/** Kan en rett legges på denne dagen? Dager som har vært, er historikk og ikke noe man planlegger. */
export const canPlanOn = (date: IsoDate, today: IsoDate): boolean =>
  date >= today && date <= addDays(today, MAX_DAYS_AHEAD);

/** Så langt tilbake går det an å registrere en rett som laget. Rommer den som registrerer i etterkant. */
const MAX_DAYS_BACK = 31;

/** Kan en rett registreres som laget denne dagen? Aldri frem i tid. */
export const canHaveCookedOn = (date: IsoDate, today: IsoDate): boolean =>
  date <= today && date >= addDays(today, -MAX_DAYS_BACK);

/** Kan en rett flyttes hit? Fra i dag og fremover, og bakover bare når en flytting angres. */
export const canMoveTo = (date: IsoDate, today: IsoDate): boolean =>
  canPlanOn(date, today) || canHaveCookedOn(date, today);

/**
 * Dagen en rett regnes som laget når brukeren merker den i kalenderen: dagen den var planlagt, eller i dag hvis den
 * lages tidligere enn planlagt.
 */
export const assumedCookingDate = (planned: IsoDate, today: IsoDate): IsoDate =>
  planned < today ? planned : today;
