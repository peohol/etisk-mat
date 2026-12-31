import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Recipe, RecipeCategories } from "@etisk-mat/domain";
import type { RecipeView } from "@/lib/recipe-data";

/* Grunnlaget for utredningen av porsjonssystemet (docs/plans/porsjonssystem/). Leser bare committede filer og regner
   med appens egne funksjoner, så samme grunnlag alltid gir samme tall. Brukes ikke av nettstedet. */

const PIPELINE_DIR = fileURLToPath(new URL("../../../../data/pipeline/", import.meta.url));

/** Ingredienser som er vann. De har vekt, men ingen energi, og mye av dem kan koke bort. */
const WATER_IDS: ReadonlySet<string> = new Set(["ing-mvt-vann", "ing-vann"]);

export interface PortionLine {
  name: string;
  /** Kildens egne ord. */
  source: string[];
  /** Vekten som regnes som spist, og energien, for hele oppskriften. `null` = ukjent vekt. */
  grams: number | null;
  kcal: number | null;
  note?: string;
}

/** Tallene for én oppskrift. Vekt er alltid summen av råvarene slik de regnes som spist, ikke ferdig rett. */
export interface PortionFacts {
  recipeId: string;
  slug: string;
  title: string;
  onSite: boolean;
  categories: RecipeCategories;
  sourceUrl: string | null;
  servings: {
    registered: number;
    /** Kilden oppgir ett tall, et intervall, eller ingenting (da er tallet et kontrollert anslag). */
    basis: "kilde" | "intervall" | "anslag";
    /** Kildens egne ord om porsjonene. */
    sourceText: string | null;
  };
  total: { kcal: number | null; rawGrams: number; waterGrams: number };
  perServing: {
    kcal: number | null;
    rawGrams: number;
    waterGrams: number;
    proteinGrams: number | null;
    saltGrams: number | null;
    nok: number | null;
  };
  /** kcal per 100 g råvarer, med og uten vannet som er tilsatt. */
  kcalPer100g: { withWater: number | null; withoutWater: number | null };
  lines: PortionLine[];
}

interface SourceExtract {
  servingsText?: string;
  sourceUrl?: string;
}

/** Uthentingen fra kilden per oppskrift, fra arbeidsfilene i pipelinen. */
export function sourceExtracts(): ReadonlyMap<string, SourceExtract> {
  const json = (path: string): unknown =>
    JSON.parse(readFileSync(`${PIPELINE_DIR}${path}`, "utf8"));
  return new Map(
    readdirSync(`${PIPELINE_DIR}recipes`)
      .filter((file) => file.endsWith(".json"))
      .flatMap((file): [string, SourceExtract][] => {
        const { recipe, candidateId } = json(`recipes/${file}`) as {
          recipe: { id: string };
          candidateId?: string;
        };
        return candidateId === undefined
          ? []
          : [[recipe.id, json(`work/${candidateId}/extract.json`) as SourceExtract]];
      }),
  );
}

const sum = (values: readonly (number | undefined)[]) =>
  values.reduce<number>((total, value) => total + (value ?? 0), 0);
const round = (value: number, digits = 0) => Number(value.toFixed(digits));

export function portionFacts(
  view: RecipeView,
  recipe: Recipe,
  extract: SourceExtract | undefined,
  onSite: boolean,
): PortionFacts {
  const { servings, ingredientContributions: lines } = view;
  const kcal = view.energyPerServingKcal;
  const rawGrams = sum(lines.map(({ eatenGrams }) => eatenGrams));
  const waterGrams = sum(
    lines.filter(({ ingredientId }) => WATER_IDS.has(ingredientId)).map((line) => line.eatenGrams),
  );
  const nutrient = (unit: "g_protein" | "g_salt") =>
    lines.some(({ nutrients }) => nutrients[unit] !== undefined)
      ? round(sum(lines.map(({ nutrients }) => nutrients[unit])) / servings, 1)
      : null;
  const density = (grams: number) =>
    kcal === null || grams <= 0 ? null : round((100 * kcal * servings) / grams);
  return {
    recipeId: recipe.id,
    slug: recipe.slug,
    title: view.title,
    onSite,
    categories: recipe.categories ?? { meals: [], servingRoles: [], dishTypes: [] },
    sourceUrl: extract?.sourceUrl ?? recipe.source.url ?? null,
    servings: {
      registered: servings,
      basis: recipe.servingsRange ? "intervall" : recipe.servingsNotInSource ? "anslag" : "kilde",
      sourceText: extract?.servingsText ?? null,
    },
    total: {
      kcal: kcal === null ? null : round(kcal * servings),
      rawGrams: round(rawGrams),
      waterGrams: round(waterGrams),
    },
    perServing: {
      kcal: kcal === null ? null : round(kcal),
      rawGrams: round(rawGrams / servings),
      waterGrams: round(waterGrams / servings),
      proteinGrams: nutrient("g_protein"),
      saltGrams: nutrient("g_salt"),
      nok: view.comparablePriceNok === undefined ? null : round(view.comparablePriceNok, 1),
    },
    kcalPer100g: { withWater: density(rawGrams), withoutWater: density(rawGrams - waterGrams) },
    lines: recipe.ingredients.map((line, index) => {
      const contribution = lines[index];
      const known = contribution?.eatenGrams !== undefined;
      return {
        name: view.ingredients[index]!.lineName,
        source: line.sourceLines ?? [],
        grams: known ? round(contribution.eatenGrams!, 1) : null,
        kcal: known ? round(contribution.nutrients.kcal ?? 0) : null,
        ...(line.note !== undefined ? { note: line.note } : {}),
      };
    }),
  };
}
