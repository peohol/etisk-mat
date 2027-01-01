import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  addDays,
  isUuid,
  usableLeftovers,
  type IsoDate,
  type PlannedDish,
  type SideChoice,
  type UserPreferences,
} from "@etisk-mat/domain";
import { exclusionsOf } from "@/lib/exclusions";
import { loadMealSource } from "@/lib/recipe-data";
import type { RecipeListItem } from "@/lib/recipe-list";
import { isFeatureEnabled } from "@/lib/supabase/feature-switch";
import { createSupabaseAuthClient, getAuthenticatedUser } from "@/lib/supabase/server";
import { todayInNorway } from "./dates";
import { plannedSides, type PlannedSides } from "./sides";
import { createMealCalendarStore, type CalendarSettings, type MealCalendarStore } from "./store";

/* Henter kalenderen til den som er innlogget. Brukeren kommer alltid fra økten, aldri fra klienten. */

/** Økten til den som bruker kalenderen. Null når ingen er innlogget, eller når kalenderen er slått av. */
export async function calendarSession(): Promise<{
  client: SupabaseClient;
  userId: string;
} | null> {
  const user = await getAuthenticatedUser();
  if (!user || !(await isFeatureEnabled("meal_calendar"))) return null;
  const client = await createSupabaseAuthClient();
  return client && { client, userId: user.id };
}

export async function mealCalendar(): Promise<MealCalendarStore | null> {
  const session = await calendarSession();
  return session && createMealCalendarStore(session.client, session.userId);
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

/** Brukerens valg for kalenderen, eller null når den ikke kan vises. */
export const loadCalendarSettings = (): Promise<CalendarSettings | null> =>
  optional((calendar) => calendar.settings());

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
    // Rester lages ikke på nytt, så de er aldri retten som lages.
    const isTheDish = (dish: PlannedDish) => dish.recipeId === recipeId && !dish.leftoversOf;
    const chosen = chosenId && isUuid(chosenId) ? await calendar.find(chosenId) : null;
    if (chosen && isTheDish(chosen)) return chosen;
    return (await calendar.between(today, today)).find(isTheDish) ?? null;
  });

/** Det av matprofilen kalenderen regner med. */
export type ProfileChoices = Pick<
  UserPreferences,
  "ingredients" | "recipeFilters" | "pantryIngredientIds"
>;

/** Tilbehøret til det brukeren har planlagt. */
export const loadPlannedSides = async ({
  ingredients,
  recipeFilters,
}: Pick<ProfileChoices, "ingredients" | "recipeFilters">): Promise<PlannedSides> =>
  plannedSides(await loadMealSource(), exclusionsOf(ingredients), recipeFilters.diet);

/** Tilbehøret til `dishes`. Null når ingen av dem skal lages, eller når det ikke kan vises. */
export async function loadSidesToShow(
  dishes: readonly PlannedDish[],
  preferences: UserPreferences | null,
): Promise<PlannedSides | null> {
  if (!preferences || !dishes.some((dish) => !dish.cooked && !dish.leftoversOf)) return null;
  try {
    return await loadPlannedSides(preferences);
  } catch (error) {
    console.error("Tilbehøret kunne ikke hentes:", error);
    return null;
  }
}

/** En planlagt rett slik den vises. */
export interface CalendarDish extends PlannedDish {
  /** Null når oppskriften ikke lenger er synlig. */
  recipe: Pick<RecipeListItem, "slug" | "title" | "imageUrl" | "timeLabel" | "servings"> | null;
  /** Tilbehøret brukeren kan velge. Det som gjelder nå, er `chosenAdditions(sideChoices, sides)`. */
  sideChoices: SideChoice[];
}

export function toCalendarDishes(
  dishes: readonly PlannedDish[],
  recipes: readonly RecipeListItem[],
  sides: Pick<PlannedSides, "choicesOf"> | null = null,
): CalendarDish[] {
  const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  return dishes.map((dish) => {
    const recipe = byId.get(dish.recipeId);
    return {
      ...dish,
      recipe: recipe
        ? {
            slug: recipe.slug,
            title: recipe.title,
            imageUrl: recipe.imageUrl,
            timeLabel: recipe.timeLabel,
            servings: recipe.servings,
          }
        : null,
      sideChoices: (recipe && !dish.cooked && sides?.choicesOf(dish)) || [],
    };
  });
}

/** Hvor mange av de neste rettene forsiden viser. Resten står i kalenderen. */
const MAX_UPCOMING = 3;

export interface FrontPageDishes {
  todays: CalendarDish[];
  /** Rettene som gjenstår de neste dagene. */
  upcoming: KnownDish[];
  leftovers: KnownDish[];
}

/** En rett med en oppskrift som fortsatt er synlig. */
export type KnownDish = CalendarDish & { recipe: NonNullable<CalendarDish["recipe"]> };

const knownDish = ({ recipe, ...dish }: CalendarDish): KnownDish[] =>
  recipe ? [{ ...dish, recipe }] : [];

/** Rettene det er rester av i dag, som ikke er lagt på noen dag. De som ble laget først, står først. */
export const dishesWithLeftovers = (dishes: readonly CalendarDish[], today: IsoDate): KnownDish[] =>
  dishes
    .filter((dish) => usableLeftovers(dish, today) > 0)
    .flatMap(knownDish)
    .sort((a, b) => a.cooked!.on.localeCompare(b.cooked!.on));

/** Det forsiden har å vise fra kalenderen, eller null når det ikke er noe. `dishes` går også bakover, for restene. */
export function frontPageDishes(
  dishes: readonly CalendarDish[],
  today: IsoDate,
): FrontPageDishes | null {
  const todays = dishes.filter((dish) => dish.date === today);
  const upcoming = dishes
    .filter((dish) => dish.date > today && !dish.cooked)
    .flatMap(knownDish)
    .slice(0, MAX_UPCOMING);
  const leftovers = dishesWithLeftovers(dishes, today);
  return todays.length + upcoming.length + leftovers.length > 0
    ? { todays, upcoming, leftovers }
    : null;
}
