import { datesFrom, INGREDIENT_CATEGORY_LABELS_NB, IngredientCategory } from "@etisk-mat/domain";
import { Icon, type IconName } from "@etisk-mat/ui";
import type { ReactNode } from "react";
import { AddDish } from "@/app/kalender/AddDish";
import { MyFavorites } from "@/app/konto/MyFavorites";
import { MyShoppingList } from "@/app/konto/MyShoppingList";
import HomePage from "@/app/page";
import { CalendarEditor } from "@/components/calendar/CalendarEditor";
import { FeaturedRecipes } from "@/components/FeaturedRecipes";
import { PantryMatcher } from "@/components/PantryMatcher";
import { SearchResults } from "@/components/SearchResults";
import { loadPublishedIngredients } from "@/data/published-ingredients";
import { formatDay, relativeDay, todayInNorway } from "@/lib/meal-calendar/dates";
import { DEFAULT_PREFERENCES, type ServerPreferences } from "@/lib/preferences/types";
import { withLiveRatings } from "@/lib/ratings/card-ratings";
import { loadVisibleRecipeListItems } from "@/lib/recipe-visibility";
import { loadIngredientSearchItems } from "@/lib/search-data";
import { aggregateShoppingList, type ShoppingContribution } from "@/lib/shopping-list/aggregate";
import type { MyShoppingListData } from "@/lib/shopping-list/shopping-list";
import { CookedExample, FailedExample, ShoppingExample } from "./live-examples";
import type { SituationId } from "./situations";
import { Stage } from "./Stage";

/* Sidene i verkstedet: appens egne komponenter i den tilstanden vi vil se. Innholdet er eksempler, og ingenting lagres. */

/** En konto uten valg, så verken Peders egne valg eller nettleserens påvirker eksemplene. */
const NEW_USER: ServerPreferences = {
  ...DEFAULT_PREFERENCES,
  userId: "illustrasjonsverksted",
  savedAt: new Date(0).toISOString(),
  ingredientChanges: {},
};
/** Listesidene i appen er smale, som på de ekte sidene. */
const NARROW = 656;

function Page({
  icon,
  title,
  text,
  narrow,
  children,
}: {
  icon: IconName;
  title: string;
  text?: string;
  narrow?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="emd-page" style={narrow ? { maxWidth: NARROW } : undefined}>
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">
            <Icon name={icon} size={26} />
            {title}
          </h1>
          {text ? (
            <p className="em-muted" style={{ fontSize: 14, marginTop: 6, maxWidth: 620 }}>
              {text}
            </p>
          ) : null}
        </div>
      </div>
      {children}
    </div>
  );
}

const shoppingList = (
  contributions: readonly ShoppingContribution[],
  names: ReadonlyMap<string, { name: string; category: IngredientCategory }>,
) =>
  aggregateShoppingList({
    contributions,
    metaById: names,
    checkedIngredientIds: new Set(),
    categoryOrder: IngredientCategory.options,
    categoryLabels: INGREDIENT_CATEGORY_LABELS_NB,
  });

const SHOPPING_TEXT =
  "Legg til retter fra «Hva kan jeg lage?». Ingrediensene du mangler samles her – summert, sortert etter kategori og med et grovt prisanslag.";

function EmptyList() {
  return (
    <Stage id="handleliste">
      <Page icon="cart" title="Handleliste" text={SHOPPING_TEXT} narrow>
        <MyShoppingList data={{ plannedRecipes: [], list: shoppingList([], new Map()) }} />
      </Page>
    </Stage>
  );
}

/** Tenkte varer og priser, bare til å krysse av. */
const EXAMPLE_ITEMS: [string, IngredientCategory, number, number][] = [
  ["Gulrot", "grønnsak", 400, 10],
  ["Purre", "grønnsak", 200, 14],
  ["Tomat", "grønnsak", 350, 17],
  ["Eple", "frukt", 300, 11],
  ["Sitron", "frukt", 120, 8],
  ["Kikerter", "belgfrukt", 480, 26],
  ["Grovt brød", "tørrvarer_bakevarer", 750, 38],
];
function doneList(): MyShoppingListData {
  const names = new Map(EXAMPLE_ITEMS.map(([name, category]) => [name, { name, category }]));
  return {
    plannedRecipes: [
      {
        recipeId: "eksempel",
        title: "Kikertgryte (eksempel)",
        href: null,
        missingCount: EXAMPLE_ITEMS.length,
      },
    ],
    list: shoppingList(
      EXAMPLE_ITEMS.map(([ingredientId, , grams, priceCentralNok]) => ({
        ingredientId,
        grams,
        priceCentralNok,
      })),
      names,
    ),
  };
}

function AllBought() {
  return (
    <Page icon="cart" title="Handleliste" text={SHOPPING_TEXT} narrow>
      <ShoppingExample data={doneList()} />
    </Page>
  );
}

function NoFavorites() {
  return (
    <Stage id="favoritter">
      <Page
        icon="favorite"
        title="Favoritter"
        text="Oppskrifter og ingredienser du har lagret som favoritt, samlet på ett sted."
        narrow
      >
        <MyFavorites favorites={[]} />
      </Page>
    </Stage>
  );
}

async function NoResults() {
  const [recipes, ingredients] = await Promise.all([
    loadVisibleRecipeListItems(),
    loadIngredientSearchItems("catalogue"),
  ]);
  return (
    <Stage id="sok">
      <SearchResults
        recipes={recipes}
        ingredients={ingredients}
        initialQuery="enhjørningkake"
        serverInitial={NEW_USER}
      />
    </Stage>
  );
}

const WEEK = 7;
function EmptyCalendar() {
  const today = todayInNorway();
  return (
    <Stage id="kalender">
      <Page icon="calendar" title="Kalender">
        <CalendarEditor
          choices={[]}
          hiddenCount={0}
          ahead={[]}
          usualEating={null}
          tracksCooking={false}
        >
          <ol className="emd-week">
            {datesFrom(today, WEEK).map((date) => {
              const [near, day] = [relativeDay(date, today), formatDay(date)];
              return (
                <li key={date} className={`emd-day is-empty${date === today ? " is-today" : ""}`}>
                  <h2 className="emd-day__name">
                    {near === day ? null : <strong>{near}</strong>}
                    <span>{day}</span>
                  </h2>
                  <AddDish date={date} label="Legg til middag" />
                </li>
              );
            })}
          </ol>
        </CalendarEditor>
      </Page>
    </Stage>
  );
}

async function Pantry() {
  const [ingredients, searchIngredients] = await Promise.all([
    loadPublishedIngredients(),
    loadIngredientSearchItems("published"),
  ]);
  return (
    <Stage id="hva-kan-jeg-lage">
      <Page
        icon="fridge"
        title="Hva kan jeg lage?"
        text="Huk av ingrediensene du har hjemme, så rangerer vi oppskriftene etter hvor godt de passer. Du kan også la oss erstatte kjøtt og fisk med vegetariske alternativer du har tilgjengelig."
      >
        <PantryMatcher
          ingredients={ingredients.map(({ id, canonicalName, category }) => ({
            id,
            name: canonicalName,
            category,
          }))}
          recipes={[]}
          isLoggedIn
          serverInitial={NEW_USER}
          plannedRecipeIds={[]}
          searchIngredients={searchIngredients}
        />
      </Page>
    </Stage>
  );
}

function Offline() {
  return (
    <Stage id="uten-nett">
      <div className="emd-page">
        <p data-uten-nett className="em-muted" style={{ padding: "40px 0", textAlign: "center" }}>
          Appen har ingen egen side for dette i dag. Nettleseren viser sin egen feilmelding.
        </p>
      </div>
    </Stage>
  );
}

function Home() {
  return (
    <Stage id="forside">
      <HomePage />
    </Stage>
  );
}

/** En tenkt samling, bygd som toppen av forsiden, med ekte oppskrifter. De er ikke valgt etter sesong. */
async function SeasonCollection() {
  const recipes = (await withLiveRatings(await loadVisibleRecipeListItems())).sort(
    (a, b) => Number(Boolean(b.imageUrl)) - Number(Boolean(a.imageUrl)),
  );
  return (
    <Stage id="sesong">
      <div className="emd-page">
        <section className="emd-hero" style={{ paddingBottom: 28 }}>
          <h1 className="emd-h1">I sesong nå</h1>
          <p className="emd-hero__lede" style={{ marginTop: 12 }}>
            Slik kunne en samling med sesongens oppskrifter sett ut. Appen har ingen slik side i
            dag.
          </p>
        </section>
        <FeaturedRecipes items={recipes} serverInitial={NEW_USER} />
      </div>
    </Stage>
  );
}

const EXAMPLES: Record<SituationId, () => ReactNode | Promise<ReactNode>> = {
  handleliste: EmptyList,
  favoritter: NoFavorites,
  sok: NoResults,
  kalender: EmptyCalendar,
  "hva-kan-jeg-lage": Pantry,
  ferdig: () => <CookedExample today={todayInNorway()} />,
  "alt-handlet": AllBought,
  feil: FailedExample,
  "uten-nett": Offline,
  forside: Home,
  sesong: SeasonCollection,
};

export function Example({ id }: { id: SituationId }) {
  const View = EXAMPLES[id];
  return <View />;
}
