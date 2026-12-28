import {
  canPlanOn,
  datesFrom,
  DEFAULT_MEAL,
  type IsoDate,
  type PlannedDish,
} from "@etisk-mat/domain";
import { loadPreferences } from "@/app/konto/preferences-actions";
import { PlannedDishRow } from "@/components/calendar/PlannedDishRow";
import { partitionByExclusions } from "@/lib/exclusions";
import { formatDay, relativeDay } from "@/lib/meal-calendar/dates";
import { toCalendarDishes } from "@/lib/meal-calendar/server";
import type { RecipeListItem } from "@/lib/recipe-list";
import { loadVisibleRecipeListItems } from "@/lib/recipe-visibility";
import { AddDish, type DishChoice } from "./AddDish";

export const DAYS_SHOWN = 7;

const isDinner = ({ categories }: RecipeListItem) =>
  categories?.meals.includes(DEFAULT_MEAL) === true &&
  categories.servingRoles.includes("hovedrett");

const toChoice = (recipe: RecipeListItem): DishChoice => ({
  slug: recipe.slug,
  title: recipe.title,
  searchText: recipe.searchText,
  imageUrl: recipe.imageUrl,
  totalTimeMinutes: recipe.totalTimeMinutes,
  isDinner: isDinner(recipe),
});

export async function Days({
  first,
  today,
  planned,
}: {
  first: IsoDate;
  today: IsoDate;
  planned: readonly PlannedDish[];
}) {
  const [recipes, preferences] = await Promise.all([
    loadVisibleRecipeListItems(),
    loadPreferences(),
  ]);
  const { visible, hidden } = partitionByExclusions(recipes, {
    excludedAllergens: preferences?.ingredients.excludedAllergens ?? [],
    excludedIngredientIds: preferences?.ingredients.excludedIngredientIds ?? [],
  });
  const choices = visible.map(toChoice).sort((a, b) => a.title.localeCompare(b.title, "nb"));
  const dishes = toCalendarDishes(planned, recipes);

  return (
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
              <PlannedDishRow key={dish.id} dish={dish} today={today} removable />
            ))}
            {canPlanOn(date, today) ? (
              <AddDish
                date={date}
                label={ofTheDay.length > 0 ? "Legg til en rett til" : "Legg til middag"}
                choices={choices}
                hiddenCount={hidden.length}
              />
            ) : ofTheDay.length === 0 ? (
              <p className="em-faint emd-day__empty">Ingenting planlagt</p>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
