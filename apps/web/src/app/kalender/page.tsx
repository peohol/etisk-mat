import type { Metadata } from "next";
import Link from "next/link";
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
import { CalendarEditor } from "@/components/calendar/CalendarEditor";
import { CalendarOptions } from "@/components/calendar/CalendarOptions";
import type { DishChoice } from "@/components/calendar/DishPicker";
import { LeftoversToUse } from "@/components/calendar/LeftoversToUse";
import { PlannedDishRow } from "@/components/calendar/PlannedDishRow";
import { LoginGate } from "@/components/LoginGate";
import { partitionByExclusions } from "@/lib/exclusions";
import {
  formatDay,
  LEFTOVER_LOOKBACK_DAYS,
  PLANNING_DAYS,
  relativeDay,
  todayInNorway,
} from "@/lib/meal-calendar/dates";
import {
  dishesWithLeftovers,
  loadCalendarSettings,
  loadPlannedDishes,
  toCalendarDishes,
} from "@/lib/meal-calendar/server";
import type { CalendarSettings } from "@/lib/meal-calendar/store";
import type { RecipeListItem } from "@/lib/recipe-list";
import { loadVisibleRecipeListItems } from "@/lib/recipe-visibility";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { AddDish } from "./AddDish";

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
  totalTimeMinutes: recipe.totalTimeMinutes,
  isDinner: isDinner(recipe),
  blocked: blocked.has(recipe.id),
});

/** Porsjonene som ble spist samme dag sist brukeren sa det. Forslaget neste gang. */
const lastEating = (dishes: readonly PlannedDish[]): number | null =>
  dishes
    .flatMap(({ portions, leftoversOf }) => (leftoversOf ? [] : (portions.eating ?? [])))
    .at(-1) ?? null;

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
  const [recipes, preferences] = await Promise.all([
    loadVisibleRecipeListItems(),
    loadPreferences(),
  ]);
  const blocked = new Set(settings.blockedRecipeIds);
  const { visible, hidden } = partitionByExclusions(recipes, {
    excludedAllergens: preferences?.ingredients.excludedAllergens ?? [],
    excludedIngredientIds: preferences?.ingredients.excludedIngredientIds ?? [],
  });
  const choices = visible
    .map((recipe) => toChoice(recipe, blocked))
    .sort((a, b) => a.title.localeCompare(b.title, "nb"));
  const dishes = toCalendarDishes(planned, recipes);
  const nearDishes = toCalendarDishes(near, recipes);

  return (
    <CalendarEditor
      choices={choices}
      hiddenCount={hidden.length}
      ahead={nearDishes.filter(({ date }) => date >= today)}
      usualEating={lastEating(near)}
      tracksCooking={settings.tracksCooking}
    >
      <LeftoversToUse dishes={dishesWithLeftovers(nearDishes, today)} today={today} />
      <ol className="emd-week">
        {datesFrom(first, DAYS_SHOWN).map((date) => {
          const ofTheDay = dishes.filter((dish) => dish.date === date);
          const near = relativeDay(date, today);
          const day = formatDay(date);
          return (
            <li
              key={date}
              className={[
                "emd-day",
                date === today && "is-today",
                ofTheDay.length === 0 && "is-empty",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <h2 className="emd-day__name">
                {near === day ? null : <strong>{near}</strong>}
                <span>{day}</span>
              </h2>
              {ofTheDay.map((dish) => (
                <PlannedDishRow key={dish.id} dish={dish} today={today} editable />
              ))}
              {canPlanOn(date, today) ? (
                <AddDish
                  date={date}
                  label={ofTheDay.length > 0 ? "Legg til en rett til" : "Legg til middag"}
                />
              ) : ofTheDay.length === 0 ? (
                <p className="em-faint emd-day__empty">Ingenting planlagt</p>
              ) : null}
            </li>
          );
        })}
      </ol>
      <CalendarOptions
        tracksCooking={settings.tracksCooking}
        blocked={settings.blockedRecipeIds.flatMap((id) => {
          const recipe = recipes.find((item) => item.id === id);
          return recipe ? [{ id, title: recipe.title }] : [];
        })}
      />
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
