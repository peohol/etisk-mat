import "server-only";
import { addDays, isUuid, type IsoDate, type PlannedDish } from "@etisk-mat/domain";
import type { RecipeListItem } from "@/lib/recipe-list";
import { isFeatureEnabled } from "@/lib/supabase/feature-switch";
import { createSupabaseAuthClient, getAuthenticatedUser } from "@/lib/supabase/server";
import { todayInNorway } from "./dates";
import { createMealCalendarStore, type MealCalendarStore } from "./store";

/* Henter kalenderen til den som er innlogget. Brukeren kommer alltid fra økten, aldri fra klienten. */

/** Null når ingen er innlogget, eller når kalenderen er slått av. */
export async function mealCalendar(): Promise<MealCalendarStore | null> {
  const user = await getAuthenticatedUser();
  if (!user || !(await isFeatureEnabled("meal_calendar"))) return null;
  const client = await createSupabaseAuthClient();
  return client && createMealCalendarStore(client, user.id);
}

/** Kalenderen er et tillegg på forsiden og oppskriftssidene. En feil her skal aldri stoppe resten av siden. */
async function optional<T>(read: (calendar: MealCalendarStore) => Promise<T>): Promise<T | null> {
  try {
    const calendar = await mealCalendar();
    return calendar && (await read(calendar));
  } catch (error) {
    console.error("Kalenderen kunne ikke hentes:", error);
    return null;
  }
}

/** Det som er planlagt i en periode, eller null når kalenderen ikke kan vises. */
export const loadPlannedDishes = (from: IsoDate, days: number): Promise<PlannedDish[] | null> =>
  optional((calendar) => calendar.between(from, addDays(from, days - 1)));

/**
 * Den planlagte retten matlagingen gjelder: den som er valgt i kalenderen, ellers dagens. Null når oppskriften lages
 * utenom planen.
 */
export const plannedDishFor = (
  recipeId: string,
  chosenId: string | undefined,
): Promise<PlannedDish | null> =>
  optional(async (calendar) => {
    const today = todayInNorway();
    const chosen = chosenId && isUuid(chosenId) ? await calendar.find(chosenId) : null;
    if (chosen?.recipeId === recipeId) return chosen;
    return (
      (await calendar.between(today, today)).find((dish) => dish.recipeId === recipeId) ?? null
    );
  });

/** En planlagt rett slik den vises. */
export interface CalendarDish extends Pick<PlannedDish, "id" | "date" | "cooked"> {
  /** Null når oppskriften ikke lenger er synlig. */
  recipe: Pick<RecipeListItem, "slug" | "title" | "imageUrl" | "totalTimeMinutes"> | null;
}

export function toCalendarDishes(
  dishes: readonly PlannedDish[],
  recipes: readonly RecipeListItem[],
): CalendarDish[] {
  const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  return dishes.map(({ id, date, cooked, recipeId }) => {
    const recipe = byId.get(recipeId);
    return {
      id,
      date,
      cooked,
      recipe: recipe
        ? {
            slug: recipe.slug,
            title: recipe.title,
            imageUrl: recipe.imageUrl,
            totalTimeMinutes: recipe.totalTimeMinutes,
          }
        : null,
    };
  });
}

/** Hvor mange av de neste rettene forsiden viser. Resten står i kalenderen. */
const MAX_UPCOMING = 3;

export interface FrontPageDishes {
  todays: CalendarDish[];
  /** Rettene som gjenstår de neste dagene. */
  upcoming: (CalendarDish & { recipe: NonNullable<CalendarDish["recipe"]> })[];
}

/** Det forsiden har å vise fra kalenderen, eller null når det ikke er noe. */
export function frontPageDishes(
  dishes: readonly CalendarDish[],
  today: IsoDate,
): FrontPageDishes | null {
  const todays = dishes.filter((dish) => dish.date === today);
  const upcoming = dishes
    .flatMap(({ recipe, ...dish }) =>
      recipe && dish.date > today && !dish.cooked ? [{ ...dish, recipe }] : [],
    )
    .slice(0, MAX_UPCOMING);
  return todays.length + upcoming.length > 0 ? { todays, upcoming } : null;
}
