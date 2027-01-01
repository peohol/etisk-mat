import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
  addDays,
  canPlanOn,
  datesFrom,
  DEFAULT_MEAL,
  IsoDate,
  type PlannedDish,
} from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import { loadPreferences } from "@/app/konto/preferences-actions";
import { AgentChanges } from "@/components/calendar/AgentChanges";
import { CalendarEditor } from "@/components/calendar/CalendarEditor";
import { CalendarOptions } from "@/components/calendar/CalendarOptions";
import { CalendarWeek } from "@/components/calendar/CalendarWeek";
import type { DishChoice } from "@/components/calendar/DishPicker";
import { ProposeDinners } from "@/components/calendar/ProposeDinners";
import { MealSummary } from "@/components/calendar/MealSummary";
import { LeftoversToUse } from "@/components/calendar/LeftoversToUse";
import { LoginGate } from "@/components/LoginGate";
import { exclusionsOf, partitionByExclusions } from "@/lib/exclusions";
import { loadRecentAgentChanges } from "@/lib/meal-calendar/agent-change-store";
import { describeChanges } from "@/lib/meal-calendar/agent-changes";
import { LEFTOVER_LOOKBACK_DAYS, PLANNING_DAYS, todayInNorway } from "@/lib/meal-calendar/dates";
import { loadRecentHistory } from "@/lib/meal-calendar/history";
import {
  dishesWithLeftovers,
  loadCalendarSettings,
  loadPlannedDishes,
  loadSidesToShow,
  toCalendarDishes,
} from "@/lib/meal-calendar/server";
import type { CalendarSettings } from "@/lib/meal-calendar/store";
import type { RecipeListItem } from "@/lib/recipe-list";
import { loadVisibleRecipeListItems } from "@/lib/recipe-visibility";
import { isFeatureEnabled } from "@/lib/supabase/feature-switch";
import { getAuthenticatedUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Kalender – Etisk mat" };

// Leser innlogget bruker (cookies) per forespørsel.
export const dynamic = "force-dynamic";

const DAYS_SHOWN = 7;

const isDinner = ({ categories }: RecipeListItem) =>
  categories?.meals.includes(DEFAULT_MEAL) === true &&
  categories.servingRoles.includes("hovedrett");

const toChoice = (recipe: RecipeListItem, blocked: ReadonlySet<string>): DishChoice => ({
  id: recipe.id,
  slug: recipe.slug,
  title: recipe.title,
  searchText: recipe.searchText,
  imageUrl: recipe.imageUrl,
  timeLabel: recipe.timeLabel,
  isDinner: isDinner(recipe),
  blocked: blocked.has(recipe.id),
});

/** Porsjonene som ble spist samme dag sist brukeren sa det. Forslaget neste gang. */
const lastEating = (dishes: readonly PlannedDish[]): number | null =>
  dishes
    .flatMap(({ portions, leftoversOf }) => (leftoversOf ? [] : (portions.eating ?? [])))
    .at(-1) ?? null;

/** Kalenderen kan brukes uten, så resten av siden venter ikke på den. */
async function History({ today, tracksCooking }: { today: IsoDate; tracksCooking: boolean }) {
  const history = await loadRecentHistory(today);
  return history && <MealSummary {...history} tracksCooking={tracksCooking} />;
}

async function Days({
  first,
  today,
  planned,
  near,
  settings,
}: {
  first: IsoDate;
  today: IsoDate;
  planned: readonly PlannedDish[];
  /** Det som ligger på dagene man kan flytte til, og de siste dagene, for restene. */
  near: readonly PlannedDish[];
  settings: CalendarSettings;
}) {
  const [recipes, preferences, proposes, changes] = await Promise.all([
    loadVisibleRecipeListItems(),
    loadPreferences(),
    isFeatureEnabled("menu_proposals"),
    loadRecentAgentChanges(today),
  ]);
  const titles = new Map(recipes.map(({ id, title }) => [id, title]));
  const blocked = new Set(settings.blockedRecipeIds);
  const { visible, hidden } = partitionByExclusions(
    recipes,
    exclusionsOf(preferences?.ingredients ?? {}),
  );
  const choices = visible
    .map((recipe) => toChoice(recipe, blocked))
    .sort((a, b) => a.title.localeCompare(b.title, "nb"));
  const sides = await loadSidesToShow([...planned, ...near], preferences);
  const dishes = toCalendarDishes(planned, recipes, sides);
  const nearDishes = toCalendarDishes(near, recipes, sides);

  return (
    <CalendarEditor
      choices={choices}
      hiddenCount={hidden.length}
      ahead={nearDishes.filter(({ date }) => date >= today)}
      usualEating={lastEating(near)}
      tracksCooking={settings.tracksCooking}
    >
      <AgentChanges
        changes={changes.map((change) => ({
          id: change.id,
          heading: change.heading,
          lines: describeChanges(
            change.rows,
            (id) => titles.get(id) ?? "en rett som ikke er tilgjengelig lenger",
            today,
          ),
        }))}
      />
      <LeftoversToUse dishes={dishesWithLeftovers(nearDishes, today)} today={today} />
      {proposes ? (
        <ProposeDinners
          emptyDays={datesFrom(first, DAYS_SHOWN).filter(
            (date) => canPlanOn(date, today) && !planned.some((dish) => dish.date === date),
          )}
          today={today}
          savedDiet={preferences?.recipeFilters.diet ?? null}
        />
      ) : null}
      <CalendarWeek first={first} days={DAYS_SHOWN} today={today} dishes={dishes} />
      <CalendarOptions
        tracksCooking={settings.tracksCooking}
        blocked={settings.blockedRecipeIds.flatMap((id) => {
          const recipe = recipes.find((item) => item.id === id);
          return recipe ? [{ id, title: recipe.title }] : [];
        })}
      />
      <Suspense>
        <History today={today} tracksCooking={settings.tracksCooking} />
      </Suspense>
    </CalendarEditor>
  );
}

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ fra?: string | string[] }>;
}) {
  const today = todayInNorway();
  const [{ fra }, user] = await Promise.all([searchParams, getAuthenticatedUser()]);
  const first = IsoDate.catch(today).parse(fra);
  const [planned, near, settings] = user
    ? await Promise.all([
        loadPlannedDishes(first, DAYS_SHOWN),
        loadPlannedDishes(
          addDays(today, -LEFTOVER_LOOKBACK_DAYS),
          LEFTOVER_LOOKBACK_DAYS + PLANNING_DAYS,
        ),
        loadCalendarSettings(),
      ])
    : [null, null, null];

  return (
    <div className="emd-page">
      <div className="emd-pagehead">
        <h1 className="emd-h1">
          <Icon name="calendar" size={26} />
          Kalender
        </h1>
        {planned ? (
          <nav className="emd-weeknav" aria-label="Bla i kalenderen">
            <Link href={`/kalender?fra=${addDays(first, -DAYS_SHOWN)}`} className="em-linkbtn">
              Forrige uke
            </Link>
            {first === today ? null : (
              <Link href="/kalender" className="em-linkbtn">
                I dag
              </Link>
            )}
            <Link href={`/kalender?fra=${addDays(first, DAYS_SHOWN)}`} className="em-linkbtn">
              Neste uke
            </Link>
            <Link href="/handleliste" className="em-linkbtn">
              Handleliste
            </Link>
          </nav>
        ) : null}
      </div>
      {!user ? (
        <LoginGate
          title="Logg inn for å planlegge middager"
          body="Legg en rett på en dag, og finn den igjen på forsiden når du skal lage mat."
          next="/kalender"
        />
      ) : planned && near && settings ? (
        <Days first={first} today={today} planned={planned} near={near} settings={settings} />
      ) : (
        <p className="em-muted" style={{ fontSize: 14 }}>
          Kalenderen er ikke tilgjengelig akkurat nå. Det du har planlagt, er ikke borte. Prøv igjen
          senere.
        </p>
      )}
    </div>
  );
}
