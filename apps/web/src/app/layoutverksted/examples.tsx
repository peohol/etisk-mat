import { addDays, type PlannedDish } from "@etisk-mat/domain";
import { Icon, type IconName } from "@etisk-mat/ui";
import type { ReactNode } from "react";
import { loadPantry } from "@/app/hva-kan-jeg-lage/pantry";
import { Days, DAYS_SHOWN } from "@/app/kalender/Days";
import { MyFavorites } from "@/app/konto/MyFavorites";
import { MyShoppingList } from "@/app/konto/MyShoppingList";
import { HomeView } from "@/components/HomeView";
import { PantryMatcher } from "@/components/PantryMatcher";
import { RecipeCard } from "@/components/RecipeCard";
import { RecipeDetail } from "@/components/RecipeDetail";
import { RecipesList } from "@/components/RecipesList";
import { deriveLabels } from "@/lib/recipe-data";
import { todayInNorway } from "@/lib/meal-calendar/dates";
import { frontPageDishes, toCalendarDishes } from "@/lib/meal-calendar/server";
import { DEFAULT_PREFERENCES, DEFAULT_RECIPE_FILTERS } from "@/lib/preferences/types";
import { loadVisibleRecipeListItems, loadVisibleRecipeViews } from "@/lib/recipe-visibility";
import { loadIngredientSearchItems } from "@/lib/search-data";
import { buildShoppingList } from "@/lib/shopping-list/shopping-list";
import { ExampleFrame } from "./ExampleFrame";

/* Sider som ellers krever innlogging, eller data som er sjeldne: de ekte komponentene og oppskriftene, med tenkte
 * valg. Ingen av dem leser eller lagrer noe på en konto. */

const LONG_TITLE =
  "Ovnsbakte rotgrønnsaker med sitronmarinerte kikerter, ristede gresskarkjerner og urteyoghurt";
const LONG_DESCRIPTION =
  "En romslig middag for mange, med fire slags rotgrønnsaker som får god tid i ovnen, kikerter i sitron og hvitløk, og en kald saus av yoghurt og urter. Restene er like gode i matboksen dagen etter.";

/** Fast rekkefølge, så eksemplene er like hver gang. */
const byTitle = <T extends { title: string }>(recipes: readonly T[]) =>
  [...recipes].sort((a, b) => a.title.localeCompare(b.title, "nb"));

function Page({
  icon,
  title,
  text,
  kind,
  children,
}: {
  icon: IconName;
  title: string;
  text?: string;
  kind: "lists" | "calendar" | "pantry" | "recipes";
  children: ReactNode;
}) {
  return (
    <div
      className={`emd-page lx-page lx-page--${kind}`}
      style={kind === "lists" ? { maxWidth: 656 } : undefined}
    >
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">
            <Icon name={icon} size={26} />
            {title}
          </h1>
          {text ? (
            <p className="em-muted" style={{ fontSize: 14, marginTop: 6, maxWidth: 560 }}>
              {text}
            </p>
          ) : null}
        </div>
      </div>
      {children}
    </div>
  );
}

const FAVORITES_TEXT =
  "Oppskrifter og ingredienser du har lagret som favoritt, samlet på ett sted.";

async function Favorites() {
  const [recipes, ingredients] = await Promise.all([
    loadVisibleRecipeListItems(),
    loadIngredientSearchItems("published"),
  ]);
  return (
    <Page icon="favorite" title="Favoritter" text={FAVORITES_TEXT} kind="lists">
      <MyFavorites
        favorites={[
          ...byTitle(recipes)
            .slice(0, 9)
            .map(({ id, slug, title, imageUrl }) => ({
              favoriteId: id,
              kind: "recipe" as const,
              title,
              href: `/oppskrifter/${slug}`,
              imageUrl,
            })),
          {
            favoriteId: "uten-bilde",
            kind: "recipe" as const,
            title: LONG_TITLE,
            href: null,
          },
          ...ingredients.slice(0, 7).map(({ id, slug, name, imageUrl }) => ({
            favoriteId: id,
            kind: "ingredient" as const,
            title: name,
            href: `/ingredienser/${slug}`,
            imageUrl,
          })),
        ]}
      />
    </Page>
  );
}

function NoFavorites() {
  return (
    <Page icon="favorite" title="Favoritter" text={FAVORITES_TEXT} kind="lists">
      <MyFavorites favorites={[]} />
    </Page>
  );
}

async function ShoppingList() {
  const views = byTitle(await loadVisibleRecipeViews());
  // De fire rettene med flest ingredienser gir en lang liste.
  const chosen = [...views].sort((a, b) => b.ingredients.length - a.ingredients.length).slice(0, 4);
  const ids = chosen.map(({ ingredients }) => [
    ...new Set(ingredients.map(({ ingredientId }) => ingredientId)),
  ]);
  return (
    <Page
      icon="cart"
      title="Handleliste"
      text="Ingrediensene du mangler samles her, summert og sortert etter kategori, med et grovt prisanslag."
      kind="lists"
    >
      <MyShoppingList
        data={buildShoppingList(
          {
            plannedRecipes: chosen.map(({ id }, index) => ({
              recipeId: id,
              missingIngredientIds: ids[index] ?? [],
              addedAt: "2026-01-01T00:00:00Z",
            })),
            checkedIngredientIds: ids.flat().filter((_, index) => index % 5 === 0),
          },
          views,
        )}
      />
    </Page>
  );
}

async function plannedWeek() {
  const today = todayInNorway();
  const recipes = byTitle(await loadVisibleRecipeListItems()).filter(({ imageUrl }) => imageUrl);
  /** Dagene det er planlagt noe. Lørdag i eksemplet har to retter, og et par dager er tomme. */
  const days = [0, 1, 3, 5, 5];
  const planned: PlannedDish[] = days.flatMap((day, index) => {
    const recipe = recipes[index * 3];
    return recipe
      ? [
          {
            id: `utstilling-${index}`,
            date: addDays(today, day),
            meal: "middag",
            recipeId: recipe.id,
            locked: index === 1,
            cooked: null,
            portions: { servings: null, eating: null, leftovers: [] },
            leftoversOf: null,
          },
        ]
      : [];
  });
  return { today, planned, recipes };
}

async function Calendar() {
  const { today, planned, recipes } = await plannedWeek();
  return (
    <Page icon="calendar" title="Kalender" kind="calendar">
      <Days
        first={today}
        today={today}
        planned={planned}
        near={planned}
        settings={{
          tracksCooking: false,
          blockedRecipeIds: recipes.slice(-1).map(({ id }) => id),
        }}
      />
    </Page>
  );
}

async function HomeWithDinner() {
  const { today, planned, recipes } = await plannedWeek();
  const dishes = toCalendarDishes(planned.slice(0, DAYS_SHOWN), recipes);
  return (
    <HomeView
      ranked={recipes}
      serverInitial={null}
      loggedIn
      canPlan
      calendar={frontPageDishes(dishes, today)}
      today={today}
    />
  );
}

async function Pantry() {
  return (
    <Page
      icon="fridge"
      title="Hva kan jeg lage?"
      text="Huk av ingrediensene du har hjemme, så rangerer vi oppskriftene etter hvor godt de passer."
      kind="pantry"
    >
      <PantryMatcher
        {...await loadPantry()}
        isLoggedIn
        serverInitial={null}
        plannedRecipeIds={[]}
      />
    </Page>
  );
}

async function FilteredRecipes() {
  const [items, ingredients] = await Promise.all([
    loadVisibleRecipeListItems(),
    loadIngredientSearchItems("published"),
  ]);
  return (
    <RecipesList items={items} initialQuery="" serverInitial={null} ingredients={ingredients} />
  );
}

/** Kort med lange titler, uten bilde, uten vurderinger, med mange merkelapper og med mye metadata. */
async function DemandingCards() {
  const recipes = byTitle(await loadVisibleRecipeListItems());
  const [first, second, third] = recipes;
  if (!first || !second || !third) return null;
  const noImage = {
    ...second,
    title: LONG_TITLE,
    description: LONG_DESCRIPTION,
    imageUrl: undefined,
  };
  const cards = [
    { ...first, title: LONG_TITLE, description: LONG_DESCRIPTION },
    { ...second, title: "Grøt", description: "Kort og godt." },
    noImage,
    { ...third, scores: [] },
    {
      ...first,
      title: "Suppe",
      description: undefined,
      dietChips: [],
      imageUrl: undefined,
      scores: [],
    },
    { ...second, rating: { average: 4.6, count: 128 } },
  ];
  return (
    <Page icon="book" title="Krevende kort" kind="recipes">
      <div className="emd-cards lx-cards">
        {cards.map(({ title, description, dietChips, scores, imageUrl, rating }, index) => (
          <RecipeCard
            key={index}
            href="#"
            title={title}
            description={description}
            meta={
              index === 4
                ? []
                : [
                    { icon: "clock", label: "1 time 35 min" },
                    { icon: "price", label: "ca. 115—140 kr per porsjon" },
                  ]
            }
            chips={
              index % 2 === 0
                ? [...dietChips, { label: "Uten gluten" }, { label: "Rik på fiber" }]
                : dietChips
            }
            rating={rating}
            scores={scores}
            imageUrl={imageUrl}
          />
        ))}
      </div>
    </Page>
  );
}

/** To oppskrifter slått sammen til én lang, uten bilde og uten vurderinger. */
async function DemandingRecipe() {
  const [longest, next] = [...(await loadVisibleRecipeViews())].sort(
    (a, b) => b.ingredients.length + b.steps.length - (a.ingredients.length + a.steps.length),
  );
  if (!longest || !next) return null;
  const recipe = {
    ...longest,
    title: LONG_TITLE,
    description: LONG_DESCRIPTION,
    ingredients: [...longest.ingredients, ...next.ingredients],
    ingredientContributions: [...longest.ingredientContributions, ...next.ingredientContributions],
    preparationSteps: [...longest.preparationSteps, ...next.preparationSteps],
    cookingSteps: [...longest.cookingSteps, ...next.cookingSteps],
    totalTimeMinutes: 95,
    scores: [],
    rating: undefined,
  };
  return <RecipeDetail recipe={recipe} chips={deriveLabels(recipe)} />;
}

/** Varer mange har hjemme. De som ikke finnes i katalogen, hoppes over. */
const AT_HOME = [
  "egg",
  "melk",
  "smør",
  "løk",
  "hvitløk",
  "tomat",
  "potet",
  "pasta",
  "gulrot",
  "sitronsaft",
];

async function pantryChoices(): Promise<string[]> {
  const ingredients = await loadIngredientSearchItems("published");
  return ingredients.filter(({ name }) => AT_HOME.includes(name.toLowerCase())).map(({ id }) => id);
}

export async function Example({ view }: { view: ExampleView }) {
  const preferences = {
    ...DEFAULT_PREFERENCES,
    ...(view === "kjoleskap" ? { pantryIngredientIds: await pantryChoices() } : {}),
    ...(view === "filtre"
      ? {
          recipeFilters: {
            ...DEFAULT_RECIPE_FILTERS,
            meals: ["middag" as const, "lunsj" as const],
            servingRoles: ["hovedrett" as const, "smarett" as const],
            minHealth: 40,
            minEnvironment: 40,
          },
          ingredients: {
            ...DEFAULT_PREFERENCES.ingredients,
            excludedAllergens: ["egg" as const, "fisk" as const],
          },
        }
      : {}),
  };
  const View = EXAMPLES[view];
  return (
    <ExampleFrame preferences={preferences}>
      <View />
    </ExampleFrame>
  );
}

const EXAMPLES = {
  favoritter: Favorites,
  "ingen-favoritter": NoFavorites,
  handleliste: ShoppingList,
  kalender: Calendar,
  "dagens-middag": HomeWithDinner,
  kjoleskap: Pantry,
  filtre: FilteredRecipes,
  "krevende-kort": DemandingCards,
  "krevende-oppskrift": DemandingRecipe,
};
export type ExampleView = keyof typeof EXAMPLES;
export const isExampleView = (view: string): view is ExampleView => Object.hasOwn(EXAMPLES, view);
