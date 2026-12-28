"use server";

import { revalidatePath } from "next/cache";
import { canHaveCookedOn, canPlanOn, DEFAULT_MEAL, IsoDate, isUuid } from "@etisk-mat/domain";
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

/** Når det gikk bra: registreringen, så akkurat den kan angres. */
export interface CookedResult extends CalendarResult {
  cookedId?: string;
}

const UNAVAILABLE = "Kalenderen er ikke tilgjengelig. Last siden på nytt og prøv igjen.";
const INVALID = "Noe stemte ikke. Last siden på nytt og prøv igjen.";
const FAILED = "Det ble ikke lagret. Prøv igjen.";
const RECIPE_GONE = "Oppskriften er ikke tilgjengelig lenger.";
const DISH_GONE = "Retten er tatt bort fra kalenderen, så den ble ikke registrert.";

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

export async function removeDish(dishId: string): Promise<CalendarResult> {
  if (!isUuid(dishId)) return { error: INVALID };
  return change(async (calendar) =>
    (await calendar.remove(dishId)) === "cooked"
      ? { error: "Retten er registrert som laget. Angre det først hvis du vil fjerne den." }
      : {},
  );
}

export async function markCooked(dishId: string, cookedOn: string): Promise<CookedResult> {
  const day = IsoDate.safeParse(cookedOn);
  if (!isUuid(dishId) || !day.success || !canHaveCookedOn(day.data, todayInNorway())) {
    return { error: INVALID };
  }
  return change<CookedResult>(async (calendar) => {
    const dish = await calendar.find(dishId);
    if (!dish) return { error: DISH_GONE };
    // Alt registrert, for eksempel fra en annen enhet: samme svar, og ingenting nytt lagres.
    if (dish.cooked) return { cookedId: dish.cooked.id };
    const recipe = (await publishedRecipeViews()).find((view) => view.id === dish.recipeId);
    const admin = createSupabaseAdminClient();
    if (!recipe || !admin) return { error: RECIPE_GONE };
    const snapshot = recipeSnapshot(recipe);
    await saveRecipeSnapshot(admin, snapshot);
    if (!(await calendar.markCooked(dishId, day.data, snapshot.fingerprint))) {
      return { error: DISH_GONE };
    }
    // Leses på nytt, for ved samtidige trykk kan det være den andre registreringen som står.
    const cooked = (await calendar.find(dishId))?.cooked;
    return cooked ? { cookedId: cooked.id } : { error: FAILED };
  });
}

export async function undoCooked(cookedId: string): Promise<CalendarResult> {
  if (!isUuid(cookedId)) return { error: INVALID };
  return change(async (calendar) => {
    await calendar.undoCooked(cookedId);
    return {};
  });
}
