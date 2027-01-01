import "server-only";
import { addDays, SHOPPING_HORIZON_DAYS, type IsoDate, type PlannedDish } from "@etisk-mat/domain";
import { checkDateOf, keepsDaysOf } from "@/data/quantity-rules";
import { loadPreferences } from "@/app/konto/preferences-actions";
import { todayInNorway } from "@/lib/meal-calendar/dates";
import { calendarSession, loadPlannedSides } from "@/lib/meal-calendar/server";
import { createMealCalendarStore } from "@/lib/meal-calendar/store";
import { defaultTargetKcal } from "@/lib/personal-portion";
import { loadVisibleRecipeViews } from "@/lib/recipe-visibility";
import {
  createCalendarShoppingStore,
  type CalendarShoppingStore,
  type OwnItem,
} from "./calendar-store";
import {
  applyChange,
  changedIds,
  shoppingChanges,
  type CalendarChange,
  type TripChanges,
} from "./changes";
import { OPENED_LOOKBACK_DAYS } from "./packaged";
import { calendarTrips, needsShopping, type CalendarTrip } from "./trips";

/* Handlelista fra kalenderen til den som er innlogget. Brukeren kommer alltid fra økten, aldri fra klienten. */

/** Null når ingen er innlogget, eller når kalenderen er slått av. */
export async function calendarShopping(): Promise<CalendarShoppingStore | null> {
  const session = await calendarSession();
  return session && createCalendarShoppingStore(session.client, session.userId);
}

export interface CalendarShoppingData {
  today: IsoDate;
  weekdays: number[];
  trips: CalendarTrip[];
  items: OwnItem[];
}

/** Alt lista regnes ut fra. `alsoIds` er retter som skal med selv om de ligger utenfor dagene lista dekker. */
async function shoppingBasis(alsoIds: readonly string[] = []) {
  const session = await calendarSession();
  if (!session) return null;
  const store = createCalendarShoppingStore(session.client, session.userId);
  const calendar = createMealCalendarStore(session.client, session.userId);
  const today = todayInNorway();
  const [planned, weekdays, views, preferences] = await Promise.all([
    calendar.between(
      addDays(today, -OPENED_LOOKBACK_DAYS),
      addDays(today, SHOPPING_HORIZON_DAYS - 1),
    ),
    store.weekdays(),
    loadVisibleRecipeViews(),
    loadPreferences(),
  ]);
  const others = await Promise.all(
    alsoIds.filter((id) => !planned.some((dish) => dish.id === id)).map((id) => calendar.find(id)),
  );
  const dishes = [...planned, ...others.filter((dish) => dish !== null)].filter(
    (dish) => dish.cooked !== null || dish.date >= today || alsoIds.includes(dish.id),
  );
  const purchases = await store.purchases(dishes.filter(needsShopping).map(({ id }) => id));
  const sides = preferences && dishes.length > 0 ? await loadPlannedSides(preferences) : null;
  const recipeById = new Map(views.map((view) => [view.id, view]));
  const pantry = new Set(preferences?.pantryIngredientIds);
  const tripsFor = (calendarDishes: readonly PlannedDish[]) =>
    calendarTrips({
      today,
      weekdays,
      dishes: calendarDishes,
      recipeById,
      sidesOf: sides?.sidesOf,
      portionOf: sides?.portionOf,
      purchases,
      pantry,
      keepsDaysOf,
      checkDateOf,
      quantityMode: preferences?.recipeFilters.quantityMode,
      targetKcal: defaultTargetKcal(preferences?.recipeFilters),
    });
  return { store, today, weekdays, dishes, tripsFor };
}

/** Null når kalenderen er av. «failed» når noe ikke kunne hentes, så en tom liste aldri er en feil i forkledning. */
export async function loadCalendarShopping(): Promise<CalendarShoppingData | "failed" | null> {
  try {
    const basis = await shoppingBasis();
    if (!basis) return null;
    const { store, today, weekdays, dishes, tripsFor } = basis;
    return { today, weekdays, trips: tripsFor(dishes), items: await store.items() };
  } catch (error) {
    console.error("Handlelista fra kalenderen kunne ikke hentes:", error);
    return "failed";
  }
}

/** Hva endringen gjør med handlelista. Ingenting lagres. */
export async function previewShoppingChanges(change: CalendarChange): Promise<TripChanges[]> {
  const basis = await shoppingBasis(changedIds(change));
  if (!basis) return [];
  const { weekdays, dishes, tripsFor } = basis;
  return shoppingChanges(
    tripsFor(dishes),
    tripsFor(applyChange(dishes, change)),
    weekdays.length > 0,
  );
}
