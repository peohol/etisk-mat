import "server-only";
import { addDays, SHOPPING_HORIZON_DAYS, type IsoDate } from "@etisk-mat/domain";
import { loadPreferences } from "@/app/konto/preferences-actions";
import { todayInNorway } from "@/lib/meal-calendar/dates";
import { calendarSession } from "@/lib/meal-calendar/server";
import { createMealCalendarStore } from "@/lib/meal-calendar/store";
import { loadVisibleRecipeViews } from "@/lib/recipe-visibility";
import {
  createCalendarShoppingStore,
  type CalendarShoppingStore,
  type OwnItem,
} from "./calendar-store";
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

/** Null når kalenderen er av. «failed» når noe ikke kunne hentes, så en tom liste aldri er en feil i forkledning. */
export async function loadCalendarShopping(): Promise<CalendarShoppingData | "failed" | null> {
  try {
    const session = await calendarSession();
    if (!session) return null;
    const store = createCalendarShoppingStore(session.client, session.userId);
    const today = todayInNorway();
    const [planned, weekdays, items, views, preferences] = await Promise.all([
      createMealCalendarStore(session.client, session.userId).between(
        today,
        addDays(today, SHOPPING_HORIZON_DAYS - 1),
      ),
      store.weekdays(),
      store.items(),
      loadVisibleRecipeViews(),
      loadPreferences(),
    ]);
    const dishes = planned.filter(needsShopping);
    return {
      today,
      weekdays,
      items,
      trips: calendarTrips({
        today,
        weekdays,
        dishes,
        recipeById: new Map(views.map((view) => [view.id, view])),
        purchases: await store.purchases(dishes.map(({ id }) => id)),
        pantry: new Set(preferences?.pantryIngredientIds),
      }),
    };
  } catch (error) {
    console.error("Handlelista fra kalenderen kunne ikke hentes:", error);
    return "failed";
  }
}
