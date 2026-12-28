import {
  canPlanOn,
  datesFrom,
  DEFAULT_MEAL,
  type IsoDate,
  type PlannedDish,
} from "@etisk-mat/domain";
import { loadPreferences } from "@/app/konto/preferences-actions";
import { CalendarEditor } from "@/components/calendar/CalendarEditor";
import { CalendarOptions } from "@/components/calendar/CalendarOptions";
import type { DishChoice } from "@/components/calendar/DishPicker";
import { LeftoversToUse } from "@/components/calendar/LeftoversToUse";
import { PlannedDishRow } from "@/components/calendar/PlannedDishRow";
import { partitionByExclusions } from "@/lib/exclusions";
import { formatDay, relativeDay } from "@/lib/meal-calendar/dates";
import { dishesWithLeftovers, toCalendarDishes } from "@/lib/meal-calendar/server";
import type { CalendarSettings } from "@/lib/meal-calendar/store";
import type { RecipeListItem } from "@/lib/recipe-list";
import { loadVisibleRecipeListItems } from "@/lib/recipe-visibility";
import { AddDish } from "./AddDish";

export const DAYS_SHOWN = 7;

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

export async function Days({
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
