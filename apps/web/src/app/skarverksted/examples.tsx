import { addDays } from "@etisk-mat/domain";
import type { Score } from "@etisk-mat/domain";
import type { ReactNode } from "react";
import { loadIngredientCatalogue } from "@/data/ingredient-catalogue";
import { publishedIngredientNutrition } from "@/data/published-ingredient-detail";
import { todayInNorway } from "@/lib/meal-calendar/dates";
import { loadVisibleRecipeListItems } from "@/lib/recipe-visibility";
import { loadAllEntityImages, resolveEntityImageUrl } from "@/lib/supabase/entity-image";
import { ExampleFrame } from "./ExampleFrame";
import { Comparison, Gallery, States, Tasks, Values, type ComparedRow } from "./Lab";

/* Prøvesidene. Sammenligningen, kalenderen og ingrediensene bruker ekte skårer. Resten bruker tenkte verdier. */

function Page({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return (
    <div className="emd-page">
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">{title}</h1>
          {text ? (
            <p className="em-muted" style={{ fontSize: 15, marginTop: 6, maxWidth: 620 }}>
              {text}
            </p>
          ) : null}
        </div>
      </div>
      {children}
    </div>
  );
}

const lowest = (scores: readonly Score[]) => Math.min(...scores.map(({ value }) => value));

/** Et fast utvalg som spenner vidt: de med lavest og høyest skår, og noen midt imellom. */
async function variedRecipes(count: number): Promise<ComparedRow[]> {
  const recipes = (await loadVisibleRecipeListItems())
    .filter(({ scores }) => scores.length > 0)
    .sort((a, b) => lowest(a.scores) - lowest(b.scores) || a.id.localeCompare(b.id));
  const step = (recipes.length - 1) / (count - 1);
  return Array.from({ length: Math.min(count, recipes.length) }, (_, index) => {
    const { id, slug, title, imageUrl, scores } = recipes[Math.round(index * step)]!;
    return { id, title, href: `/oppskrifter/${slug}`, imageUrl, scores };
  });
}

async function Compare() {
  return (
    <Page
      title="Sammenligne oppskrifter"
      text="Åtte ekte oppskrifter under hverandre. Trykk på en overskrift for å sortere."
    >
      <Comparison rows={await variedRecipes(8)} heading="Oppskrift" />
    </Page>
  );
}

const WEEKDAY = new Intl.DateTimeFormat("nb-NO", { weekday: "long", timeZone: "UTC" });

async function Week() {
  const today = todayInNorway();
  const rows = (await variedRecipes(7)).map((row, index) => ({
    ...row,
    note: WEEKDAY.format(new Date(`${addDays(today, index)}T12:00:00Z`)),
  }));
  return (
    <Page
      title="Uke med middager"
      text="Et forslag til hvordan kalenderen kan vise skårene for hver middag. Uka får ingen samlet skår, for det finnes ingen vedtatt måte å regne den på."
    >
      <Comparison rows={rows} heading="Middag" sortable={false} />
    </Page>
  );
}

const INGREDIENTS = [
  "kikerter",
  "egg",
  "laks",
  "gulrot",
  "smor",
  "ris",
  "kyllingfilet",
  "tomat",
  "melk",
  "potet",
  "parmesan",
  "olivenolje",
];
const DIMENSIONS = ["health", "environment", "welfare"] as const;

async function IngredientScores() {
  const [ingredients, images] = await Promise.all([
    loadIngredientCatalogue(),
    loadAllEntityImages(),
  ]);
  const bySlug = new Map(ingredients.map((ingredient) => [ingredient.slug, ingredient]));
  const chosen = INGREDIENTS.flatMap((slug) => bySlug.get(slug) ?? []);
  const rest = ingredients.filter(({ slug }) => !INGREDIENTS.includes(slug)).slice(0, 8);
  const rows = [...chosen, ...rest].map((ingredient): ComparedRow => {
    const { healthScore, environmentScore, welfareScore, welfareApplicable } =
      publishedIngredientNutrition(ingredient);
    return {
      id: ingredient.id,
      title: ingredient.canonicalName,
      href: `/ingredienser/${ingredient.slug}`,
      imageUrl: resolveEntityImageUrl(images, "ingredient", ingredient.id) ?? undefined,
      scores: [healthScore, environmentScore, welfareScore].filter((score) => score !== null),
      notApplicable: welfareApplicable ? [] : ["welfare"],
    };
  });
  return (
    <Page
      title="Ingredienser med skårer"
      text="Et forslag. I dag viser ingredienslista bare navn og bilde, og skårene står på siden til hver ingrediens."
    >
      <Comparison rows={rows} dimensions={DIMENSIONS} heading="Ingrediens" />
    </Page>
  );
}

const EXAMPLES = {
  galleri: () => (
    <Page title="Alle designene samlet">
      <Gallery />
    </Page>
  ),
  verdier: () => (
    <Page title="Prøv egne verdier">
      <Values />
    </Page>
  ),
  tilstander: () => (
    <Page title="Gode, dårlige og manglende">
      <States />
    </Page>
  ),
  oppgaver: () => (
    <Page title="Test deg selv">
      <Tasks />
    </Page>
  ),
  sammenligning: Compare,
  kalender: Week,
  ingrediensskarer: IngredientScores,
} satisfies Record<string, () => ReactNode | Promise<ReactNode>>;
export type ExampleView = keyof typeof EXAMPLES;
export const isExampleView = (view: string): view is ExampleView => Object.hasOwn(EXAMPLES, view);

export function Example({ view }: { view: ExampleView }) {
  const View = EXAMPLES[view];
  return (
    <ExampleFrame>
      <View />
    </ExampleFrame>
  );
}
