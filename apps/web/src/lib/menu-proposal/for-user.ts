import "server-only";
import { addDays, type IsoDate, type PlannedDish, type SeenDish } from "@etisk-mat/domain";
import type { z } from "zod";
import { checkDateOf, keepsDaysOf } from "@/data/quantity-rules";
import { loadPublishedIngredients } from "@/data/published-ingredients";
import { todayInNorway } from "@/lib/meal-calendar/dates";
import { loadPlannedSides, type ProfileChoices } from "@/lib/meal-calendar/server";
import type { MealCalendarStore } from "@/lib/meal-calendar/store";
import { defaultTargetKcal } from "@/lib/personal-portion";
import { loadVisibleRecipeViews } from "@/lib/recipe-visibility";
import { proposeMenu, type MenuProposal } from "./propose";
import type { ProposalRequest } from "./request";

/** Så langt tilbake det teller at man nylig har hatt en rett. */
const HISTORY_DAYS = 28;

/** Har en av dagene en middag som ikke er `ours`? Rester regnes ikke med. */
export const isTaken = (
  planned: readonly PlannedDish[],
  dates: readonly IsoDate[],
  ours: readonly SeenDish[] = [],
): boolean =>
  planned.some(
    ({ id, date, leftoversOf }) =>
      leftoversOf === null && dates.includes(date) && !ours.some((dish) => dish.id === id),
  );

/**
 * Forslaget til én bruker, likt i appen og for brukerens KI-agent. Lagrer ingenting. «changed» når en av dagene alt har
 * en middag, eller når en rett som skal stå, ikke finnes lenger.
 */
export async function proposeForUser(
  { dates, wishes, keep, declined }: z.output<typeof ProposalRequest>,
  calendar: Pick<MealCalendarStore, "between" | "settings">,
  profile: ProfileChoices,
): Promise<MenuProposal | "changed"> {
  const [first, last] = [[...dates].sort()[0]!, [...dates].sort().at(-1)!];
  const [recipes, ingredients, planned, settings, sides] = await Promise.all([
    loadVisibleRecipeViews(),
    loadPublishedIngredients(),
    calendar.between(addDays(first, -HISTORY_DAYS), last),
    calendar.settings(),
    loadPlannedSides(profile),
  ]);
  const visible = new Set(recipes.map(({ id }) => id));
  if (isTaken(planned, dates) || keep.some(({ recipeId }) => !visible.has(recipeId)))
    return "changed";
  const names = new Map(
    ingredients.map(({ id, canonicalName }): [string, string] => [id, canonicalName]),
  );
  const avoided = new Set(profile.ingredients.excludedIngredientIds);
  return proposeMenu({
    today: todayInNorway(),
    packages: {
      keepsDaysOf,
      checkDateOf,
      quantityMode: profile.recipeFilters.quantityMode,
      pantry: new Set(profile.pantryIngredientIds),
    },
    dates,
    wishes,
    recipes,
    sides,
    preferences: profile.ingredients,
    targetKcal: defaultTargetKcal(profile.recipeFilters),
    without: new Set([...settings.blockedRecipeIds, ...declined]),
    keep,
    planned,
    // Et lagret valg kan gjelde en vare som siden er tatt ut.
    ingredientName: (id) =>
      names.get(id) ?? (avoided.has(id) ? "en vare vi ikke lenger har" : undefined),
  });
}
