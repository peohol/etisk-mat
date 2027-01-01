"use server";

import { revalidatePath } from "next/cache";
import {
  addDays,
  canPlanOn,
  DEFAULT_MEAL,
  SeenDish,
  type IsoDate,
  type PlannedDish,
} from "@etisk-mat/domain";
import { z } from "zod";
import { loadPreferences } from "@/app/konto/preferences-actions";
import { loadPublishedIngredients } from "@/data/published-ingredients";
import { todayInNorway } from "@/lib/meal-calendar/dates";
import { loadPlannedSides, mealCalendar } from "@/lib/meal-calendar/server";
import type { MealCalendarStore } from "@/lib/meal-calendar/store";
import { proposeMenu, type MenuProposal } from "@/lib/menu-proposal/propose";
import { AcceptedDinners, ProposalRequest } from "@/lib/menu-proposal/request";
import { MAX_PROPOSED_DAYS } from "@/lib/menu-proposal/wishes";
import { defaultTargetKcal } from "@/lib/personal-portion";
import { loadVisibleRecipeViews } from "@/lib/recipe-visibility";
import { isFeatureEnabled } from "@/lib/supabase/feature-switch";
import type { CalendarResult } from "./actions";

/* Menyforslag i kalenderen. Et forslag lagres ikke før brukeren legger det inn. */

export interface ProposalResult extends CalendarResult {
  proposal?: MenuProposal;
}

export interface AcceptResult extends CalendarResult {
  /** Det som ble lagt inn, så det kan angres samlet. */
  added?: SeenDish[];
}

const UNAVAILABLE = "Forslagene er ikke tilgjengelige akkurat nå. Prøv igjen senere.";
const INVALID = "Noe stemte ikke. Last siden på nytt og prøv igjen.";
const FAILED = "Det gikk ikke. Prøv igjen.";
const CHANGED =
  "Kalenderen eller oppskriftene er endret i mellomtiden. Trykk «Endre ønsker», se over dagene og be om et nytt forslag.";

/** Så langt tilbake det teller at man nylig har hatt en rett. */
const HISTORY_DAYS = 28;

async function withCalendar<Result extends CalendarResult>(
  action: (calendar: MealCalendarStore) => Promise<Result>,
): Promise<Result | CalendarResult> {
  try {
    const [calendar, enabled] = await Promise.all([
      mealCalendar(),
      isFeatureEnabled("menu_proposals"),
    ]);
    return calendar && enabled ? await action(calendar) : { error: UNAVAILABLE };
  } catch (error) {
    console.error("Menyforslaget feilet:", error);
    return { error: FAILED };
  }
}

const canPlanAll = (dates: readonly IsoDate[]): boolean => {
  const today = todayInNorway();
  return dates.every((date) => canPlanOn(date, today));
};

/** Også når det ikke gikk: da er det siden som er utdatert. */
function refresh(): void {
  revalidatePath("/");
  revalidatePath("/kalender");
}

/** Har en av dagene en middag som ikke er `ours`? Rester regnes ikke med. */
const isTaken = (
  planned: readonly PlannedDish[],
  dates: readonly IsoDate[],
  ours: readonly SeenDish[] = [],
): boolean =>
  planned.some(
    ({ id, date, leftoversOf }) =>
      leftoversOf === null && dates.includes(date) && !ours.some((dish) => dish.id === id),
  );

function changed(): CalendarResult {
  refresh();
  return { error: CHANGED };
}

export async function proposeDinners(input: ProposalRequest): Promise<ProposalResult> {
  const request = ProposalRequest.safeParse(input);
  if (!request.success || !canPlanAll(request.data.dates)) return { error: INVALID };
  const { dates, wishes, keep, declined } = request.data;
  return withCalendar<ProposalResult>(async (calendar) => {
    const [first, last] = [[...dates].sort()[0]!, [...dates].sort().at(-1)!];
    const [recipes, ingredients, preferences, planned, settings] = await Promise.all([
      loadVisibleRecipeViews(),
      loadPublishedIngredients(),
      loadPreferences(),
      calendar.between(addDays(first, -HISTORY_DAYS), last),
      calendar.settings(),
    ]);
    // Uten matprofilen vet vi ikke hva brukeren unngår, og da foreslår vi ingenting.
    if (!preferences) return { error: UNAVAILABLE };
    const visible = new Set(recipes.map(({ id }) => id));
    if (isTaken(planned, dates) || keep.some(({ recipeId }) => !visible.has(recipeId)))
      return changed();
    const names = new Map(
      ingredients.map(({ id, canonicalName }): [string, string] => [id, canonicalName]),
    );
    const avoided = new Set(preferences.ingredients.excludedIngredientIds);
    return {
      proposal: proposeMenu({
        dates,
        wishes,
        recipes,
        sides: await loadPlannedSides(preferences),
        preferences: preferences.ingredients,
        targetKcal: defaultTargetKcal(preferences.recipeFilters),
        without: new Set([...settings.blockedRecipeIds, ...declined]),
        keep,
        planned,
        // Et lagret valg kan gjelde en vare som siden er tatt ut.
        ingredientName: (id) =>
          names.get(id) ?? (avoided.has(id) ? "en vare vi ikke lenger har" : undefined),
      }),
    };
  });
}

/** Legger alle middagene i kalenderen, eller ingen. Har en av dagene fått noe i mellomtiden, avvises forslaget. */
export async function addProposal(input: AcceptedDinners): Promise<AcceptResult> {
  const dinners = AcceptedDinners.safeParse(input);
  if (!dinners.success || !canPlanAll(dinners.data.map(({ date }) => date)))
    return { error: INVALID };
  return withCalendar<AcceptResult>(async (calendar) => {
    const dates = dinners.data.map(({ date }) => date).sort();
    const [planned, recipes] = await Promise.all([
      calendar.between(dates[0]!, dates.at(-1)!),
      loadVisibleRecipeViews(),
    ]);
    const visible = new Set(recipes.map(({ id }) => id));
    if (isTaken(planned, dates) || dinners.data.some(({ recipeId }) => !visible.has(recipeId)))
      return changed();
    const { outcome, added } = await calendar.addAll(
      dinners.data.map((dinner) => ({ ...dinner, meal: DEFAULT_MEAL })),
    );
    if (outcome !== "done") return changed();
    // En annen enhet kan ha lagt inn noe akkurat da. Da tas forslaget ut igjen, så brukeren aldri får to middager uvitende.
    if (isTaken(await calendar.between(dates[0]!, dates.at(-1)!), dates, added)) {
      await Promise.all(added.map((dish) => calendar.remove(dish)));
      return changed();
    }
    refresh();
    return { added };
  });
}

/** Tar bort det som nettopp ble lagt inn. En rett som er låst, laget eller flyttet siden, blir stående. */
export async function undoProposal(input: SeenDish[]): Promise<CalendarResult> {
  const added = z.array(SeenDish).min(1).max(MAX_PROPOSED_DAYS).safeParse(input);
  if (!added.success) return { error: INVALID };
  return withCalendar(async (calendar) => {
    const outcomes = await Promise.all(added.data.map((dish) => calendar.remove(dish)));
    refresh();
    return outcomes.every((outcome) => outcome === "done")
      ? {}
      : { error: "Noen av middagene er endret siden, og ble stående." };
  });
}
