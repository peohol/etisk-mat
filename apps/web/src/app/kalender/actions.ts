"use server";

import { revalidatePath } from "next/cache";
import { canHaveCookedOn, canPlanOn, DEFAULT_MEAL, IsoDate, Uuid } from "@etisk-mat/domain";
import { todayInNorway } from "@/lib/meal-calendar/dates";
import { mealCalendar } from "@/lib/meal-calendar/server";
import { recipeSnapshot } from "@/lib/meal-calendar/snapshot";
import { saveRecipeSnapshot, type MealCalendarStore } from "@/lib/meal-calendar/store";
import { publishedRecipeViews } from "@/lib/recipe-data";
import { loadVisibleRecipeViews } from "@/lib/recipe-visibility";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/** Tomt når det gikk bra. */
export interface CalendarResult {
  error?: string;
}

const UNAVAILABLE = "Kalenderen er ikke tilgjengelig. Last siden på nytt og prøv igjen.";
const INVALID = "Noe stemte ikke. Last siden på nytt og prøv igjen.";
const FAILED = "Det ble ikke lagret. Prøv igjen.";

/** Felles for alle endringer: riktig bruker, forståelige feil og oppdaterte sider. */
async function change(
  action: (calendar: MealCalendarStore) => Promise<string | void>,
): Promise<CalendarResult> {
  try {
    const calendar = await mealCalendar();
    if (!calendar) return { error: UNAVAILABLE };
    const error = await action(calendar);
    // Også når det ikke gikk: da er det siden som er utdatert.
    revalidatePath("/");
    revalidatePath("/kalender");
    return error ? { error } : {};
  } catch (error) {
    console.error("Endring i kalenderen feilet:", error);
    return { error: FAILED };
  }
}

const changeDish = (
  id: string,
  action: (calendar: MealCalendarStore, id: string) => Promise<string | void>,
): Promise<CalendarResult> =>
  Uuid.safeParse(id).success
    ? change((calendar) => action(calendar, id))
    : Promise.resolve({ error: INVALID });

export async function planDish(slug: string, date: string): Promise<CalendarResult> {
  const day = IsoDate.safeParse(date);
  if (!day.success) return { error: INVALID };
  return change(async (calendar) => {
    if (!canPlanOn(day.data, todayInNorway())) return "Velg en dag fra i dag og fremover.";
    // Oppskriften slås opp blant dem brukeren kan se, så ingen andre id-er havner i kalenderen.
    const recipe = (await loadVisibleRecipeViews()).find((view) => view.slug === slug);
    if (!recipe) return "Oppskriften er ikke tilgjengelig lenger.";
    await calendar.add({ date: day.data, meal: DEFAULT_MEAL, recipeId: recipe.id });
  });
}

export async function removeDish(id: string): Promise<CalendarResult> {
  return changeDish(id, async (calendar, dishId) => {
    if ((await calendar.remove(dishId)) === "cooked") {
      return "Retten er registrert som laget. Angre det først hvis du vil fjerne den.";
    }
  });
}

export async function markCooked(id: string, cookedOn: string): Promise<CalendarResult> {
  const day = IsoDate.safeParse(cookedOn);
  if (!day.success || !canHaveCookedOn(day.data, todayInNorway())) return { error: INVALID };
  return changeDish(id, async (calendar, dishId) => {
    const removed = "Retten er tatt bort fra kalenderen, så den ble ikke registrert.";
    const dish = await calendar.find(dishId);
    if (!dish) return removed;
    // Alt registrert, for eksempel fra en annen enhet: samme svar, og ingenting nytt lagres.
    if (dish.cookedOn) return;
    const recipe = (await publishedRecipeViews()).find((view) => view.id === dish.recipeId);
    const admin = createSupabaseAdminClient();
    if (!recipe || !admin) return "Oppskriften er ikke tilgjengelig lenger.";
    const snapshot = recipeSnapshot(recipe);
    await saveRecipeSnapshot(admin, snapshot);
    if ((await calendar.markCooked(dishId, day.data, snapshot.fingerprint)) === "missing") {
      return removed;
    }
  });
}

export async function undoCooked(id: string): Promise<CalendarResult> {
  return changeDish(id, (calendar, dishId) => calendar.undoCooked(dishId));
}
