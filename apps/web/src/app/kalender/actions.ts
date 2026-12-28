"use server";

import { revalidatePath } from "next/cache";
import {
  canHaveCookedOn,
  canMoveTo,
  canPlanOn,
  DEFAULT_MEAL,
  DishMoves,
  MovedDishes,
  IsoDate,
  isUuid,
  movesWhenCooked,
  reversedMoves,
  SeenDish,
  type DishMove,
  type PlannedDish,
} from "@etisk-mat/domain";
import { todayInNorway } from "@/lib/meal-calendar/dates";
import { mealCalendar } from "@/lib/meal-calendar/server";
import { recipeSnapshot } from "@/lib/meal-calendar/snapshot";
import {
  saveRecipeSnapshot,
  type ChangeOutcome,
  type MealCalendarStore,
} from "@/lib/meal-calendar/store";
import { publishedRecipeViews } from "@/lib/recipe-data";
import { loadVisibleRecipeViews } from "@/lib/recipe-visibility";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/** Tomt når det gikk bra. */
export interface CalendarResult {
  error?: string;
}

/** Når det gikk bra: registreringen, så akkurat den kan angres. */
export interface CookedResult extends CalendarResult {
  cookedId?: string;
  /** Satt når retten var planlagt senere og ble flyttet til dagen den ble laget. */
  moved?: MovedWhenCooked;
}

export interface MovedWhenCooked {
  moves: DishMove[];
  /** Retten som lå der, og dagen den ligger på nå. */
  swappedWith?: { title: string; date: IsoDate };
}

const UNAVAILABLE = "Kalenderen er ikke tilgjengelig. Last siden på nytt og prøv igjen.";
const INVALID = "Noe stemte ikke. Last siden på nytt og prøv igjen.";
const FAILED = "Det ble ikke lagret. Prøv igjen.";
const RECIPE_GONE = "Oppskriften er ikke tilgjengelig lenger.";
const OUTCOME_ERRORS: Readonly<Record<ChangeOutcome, string | null>> = {
  done: null,
  changed: "Kalenderen er endret i mellomtiden. Se over dagene og prøv igjen.",
  taken: "Den samme retten ligger der alt.",
  fixed: "Retten er låst eller alt laget, så den kan ikke endres.",
};
const DISH_REPLACED = "Retten er byttet ut i kalenderen, så den ble ikke registrert.";
const DISH_GONE = "Retten er tatt bort fra kalenderen, så den ble ikke registrert.";

function toResult(outcome: ChangeOutcome): CalendarResult {
  const error = OUTCOME_ERRORS[outcome];
  return error ? { error } : {};
}

/** Felles for alle endringer: riktig bruker, forståelige feil og oppdaterte sider. */
async function change<Result extends CalendarResult>(
  action: (calendar: MealCalendarStore) => Promise<Result>,
): Promise<Result | CalendarResult> {
  try {
    const calendar = await mealCalendar();
    if (!calendar) return { error: UNAVAILABLE };
    const result = await action(calendar);
    // Også når det ikke gikk: da er det siden som er utdatert.
    revalidatePath("/");
    revalidatePath("/kalender");
    return result;
  } catch (error) {
    console.error("Endring i kalenderen feilet:", error);
    return { error: FAILED };
  }
}

export async function planDish(slug: string, date: string): Promise<CalendarResult> {
  const day = IsoDate.safeParse(date);
  if (!day.success) return { error: INVALID };
  return change(async (calendar) => {
    if (!canPlanOn(day.data, todayInNorway())) {
      return { error: "Velg en dag fra i dag og fremover." };
    }
    // Oppskriften slås opp blant dem brukeren kan se, så ingen andre id-er havner i kalenderen.
    const recipe = (await loadVisibleRecipeViews()).find((view) => view.slug === slug);
    if (!recipe) return { error: RECIPE_GONE };
    await calendar.add({ date: day.data, meal: DEFAULT_MEAL, recipeId: recipe.id });
    return {};
  });
}

export async function removeDish(input: SeenDish): Promise<CalendarResult> {
  const seen = SeenDish.safeParse(input);
  if (!seen.success) return { error: INVALID };
  return change(async (calendar) => {
    const outcome = await calendar.remove(seen.data);
    return outcome === "cooked"
      ? { error: "Retten er registrert som laget. Angre det først hvis du vil fjerne den." }
      : toResult(outcome);
  });
}

/** Flytter én rett, eller lar to bytte dag. */
export async function moveDishes(input: DishMove[]): Promise<CalendarResult> {
  const moves = DishMoves.safeParse(input);
  const today = todayInNorway();
  if (!moves.success || !moves.data.every(({ to }) => canMoveTo(to, today))) {
    return { error: INVALID };
  }
  return change(async (calendar) => toResult(await calendar.rearrange(moves.data)));
}

/** Bytter ut retten med en annen oppskrift samme dag. */
export async function replaceDish(input: SeenDish, toRecipeId: string): Promise<CalendarResult> {
  const seen = SeenDish.safeParse(input);
  if (!seen.success || !canPlanOn(seen.data.date, todayInNorway())) return { error: INVALID };
  return change(async (calendar) => {
    const recipe = (await loadVisibleRecipeViews()).find((view) => view.id === toRecipeId);
    if (!recipe) return { error: RECIPE_GONE };
    return toResult(await calendar.replace(seen.data, recipe.id));
  });
}

export async function lockDish(input: SeenDish, locked: boolean): Promise<CalendarResult> {
  const seen = SeenDish.safeParse(input);
  if (!seen.success || typeof locked !== "boolean") return { error: INVALID };
  return change(async (calendar) => toResult(await calendar.setLocked(seen.data, locked)));
}

/** Flytter en rett som lages før den var planlagt. Går det ikke, blir den liggende, og registreres likevel. */
async function moveToCookingDay(
  calendar: MealCalendarStore,
  dish: PlannedDish,
  cookedOn: IsoDate,
): Promise<MovedWhenCooked | undefined> {
  if (dish.date <= cookedOn) return undefined;
  const ofTheDay = await calendar.between(cookedOn, cookedOn);
  const moves = movesWhenCooked(dish, cookedOn, ofTheDay);
  if (moves.length === 0 || (await calendar.rearrange(moves)) !== "done") return undefined;
  const other = ofTheDay.find(({ id }) => id !== dish.id && moves.some((move) => move.id === id));
  const title =
    other && (await publishedRecipeViews()).find((view) => view.id === other.recipeId)?.title;
  return { moves, ...(title ? { swappedWith: { title, date: dish.date } } : {}) };
}

/** `recipeId` er oppskriften brukeren lagde. Er retten byttet ut imens, registreres den ikke. */
export async function markCooked(
  dishId: string,
  recipeId: string,
  cookedOn: string,
): Promise<CookedResult> {
  const day = IsoDate.safeParse(cookedOn);
  if (!isUuid(dishId) || !day.success || !canHaveCookedOn(day.data, todayInNorway())) {
    return { error: INVALID };
  }
  return change<CookedResult>(async (calendar) => {
    const dish = await calendar.find(dishId);
    if (!dish) return { error: DISH_GONE };
    if (dish.recipeId !== recipeId) return { error: DISH_REPLACED };
    // Alt registrert, for eksempel fra en annen enhet: samme svar, og ingenting nytt lagres.
    if (dish.cooked) return { cookedId: dish.cooked.id };
    const recipe = (await publishedRecipeViews()).find((view) => view.id === dish.recipeId);
    const admin = createSupabaseAdminClient();
    if (!recipe || !admin) return { error: RECIPE_GONE };
    const snapshot = recipeSnapshot(recipe);
    await saveRecipeSnapshot(admin, snapshot);
    const moved = await moveToCookingDay(calendar, dish, day.data);
    if (!(await calendar.markCooked(dishId, day.data, snapshot.fingerprint))) {
      return { error: DISH_GONE };
    }
    // Leses på nytt, for ved samtidige trykk kan det være den andre registreringen som står.
    const saved = await calendar.find(dishId);
    if (!saved?.cooked) return { error: FAILED };
    if (saved.recipeId !== recipeId) {
      // Byttet ut akkurat mens den ble registrert.
      await calendar.undoCooked(saved.cooked.id);
      return { error: DISH_REPLACED };
    }
    return { cookedId: saved.cooked.id, moved };
  });
}

/** `moved` er flyttingen som fulgte med registreringen. Er dagene endret siden, blir de som de er. */
export async function undoCooked(
  cookedId: string,
  moved: DishMove[] = [],
): Promise<CalendarResult> {
  const moves = MovedDishes.safeParse(moved);
  if (!isUuid(cookedId) || !moves.success) return { error: INVALID };
  return change(async (calendar) => {
    await calendar.undoCooked(cookedId);
    if (moves.data.length > 0) await calendar.rearrange(reversedMoves(moves.data));
    return {};
  });
}
