import { z } from "zod";
import {
  MEAL_SIDES,
  isMainDish,
  mealAdditions,
  primaryMealOf,
  withAdditions,
  type MealSide,
  type Recipe,
} from "@etisk-mat/domain";
import { isEnvironmentNotApplicable } from "@etisk-mat/impact";
import {
  DEFAULT_REFERENCE_CATEGORY,
  buildEffectiveRecipe,
  resolveRecipeMassLines,
} from "@etisk-mat/scoring";
import {
  committedEvidence,
  committedIngredients,
  committedRecipeView,
  committedRecipesById,
  committedSiteRecipes,
  corpus,
} from "@/lib/committed-basis";
import type { RecipeView } from "@/lib/recipe-data";

/* Grunnlaget for revisjonen av miljøskåringen (docs/scoring/miljorevisjon/). Brukes ikke av nettstedet.
   Uttrekket fryses i grunnlag.json, så simuleringene gir samme tall også når oppskriftene endres eller fjernes. */

/** Miljøindikatorene per kg vare, og avskogingsrisikoen som 0–100 (høyere = lavere risiko). */
export const STUDY_UNITS = [
  "kg_co2e",
  "m2_land",
  "l_water_scarcity",
  "g_po4e",
  "g_so2e",
  "ctue_ecotox",
  "biodiversity_risk",
] as const;
export const StudyUnit = z.enum(STUDY_UNITS);
export type StudyUnit = z.infer<typeof StudyUnit>;

/** Næringsstoffene i næringsindeksen: de med et anbefalt inntak, ikke dem som bør begrenses. */
export const INDEX_NUTRIENTS = Object.entries(DEFAULT_REFERENCE_CATEGORY.values)
  .filter(([unit, reference]) => unit === "g_protein" || /^(RI|AI)$/.test(reference.kind))
  .map(([unit, reference]) => ({ unit, daily: reference.amount }));

export const StudyIngredient = z.object({
  name: z.string(),
  /** Miljø er «ikke aktuelt» (vann, salt, tørket krydder). Regnes ikke i vekten, som i appen. */
  notApplicable: z.literal(true).optional(),
  perKg: z.partialRecord(
    StudyUnit,
    z.object({ value: z.number(), source: z.enum(["pn", "agb", "rubrikk"]) }),
  ),
  /** Energi og næringsstoffer per 100 g. */
  per100g: z.record(z.string(), z.number()),
});
export type StudyIngredient = z.infer<typeof StudyIngredient>;

export const StudyLine = z.object({ ingredientId: z.string(), grams: z.number().nonnegative() });
export type StudyLine = z.infer<typeof StudyLine>;

const AppScore = z.object({ value: z.number(), confidence: z.number() }).nullable();

/** En rett eller et måltid slik den var da grunnlaget ble frosset. Vekten er råvarene som spises. */
export const StudyDish = z.object({
  id: z.string(),
  title: z.string(),
  group: z.string(),
  servings: z.number().positive(),
  lines: z.array(StudyLine).min(1),
  /** Ferdig tilberedt vekt for hele oppskriften. Null når den ikke er vurdert. */
  cookedGrams: z.number().positive().nullable(),
  mainDish: z.boolean(),
  onSite: z.boolean(),
  /** Skårene og prisen appen viste. Null for referanserettene. */
  app: z
    .object({
      health: AppScore,
      environment: AppScore,
      welfare: AppScore,
      ethics: AppScore,
      nokPerServing: z.number().nullable(),
      /** Delskårene i miljøskåren, etter navn. */
      factors: z.record(z.string(), z.number()),
    })
    .nullable(),
});
export type StudyDish = z.infer<typeof StudyDish>;

export const StudyBasis = z.object({
  frozenAt: z.string(),
  commit: z.string(),
  ingredients: z.record(z.string(), StudyIngredient),
  dishes: z.array(StudyDish),
  /** Hovedrettene med standardtilbehøret (samme id som retten). Bare dem som får noe lagt til. */
  meals: z.array(StudyDish),
});
export type StudyBasis = z.infer<typeof StudyBasis>;

const round = (value: number, digits = 2) => Number(value.toFixed(digits));

export function studyIngredient(id: string): StudyIngredient {
  const ingredient = committedIngredients.get(id);
  const name = ingredient?.canonicalName ?? id;
  const perKg: StudyIngredient["perKg"] = {};
  const per100g: Record<string, number> = {};
  const nutrients = new Set(["kcal", ...INDEX_NUTRIENTS.map(({ unit }) => unit)]);
  for (const item of committedEvidence(id)) {
    const { dimension, value, valueUnit, valueBasis, source } = item;
    if (value === undefined || valueUnit === undefined) continue;
    const unit = StudyUnit.safeParse(valueUnit);
    if (dimension === "environment" && unit.success) {
      // Appen bruker det verste tallet når det finnes flere. Ingen ingrediens har flere i dag.
      if (perKg[unit.data] !== undefined) throw new Error(`Flere tall for ${id} ${unit.data}`);
      perKg[unit.data] = {
        value: valueBasis === "per_100g" ? value * 10 : value,
        source:
          unit.data === "biodiversity_risk"
            ? "rubrikk"
            : source?.sourceRecordId === "src-agribalyse"
              ? "agb"
              : "pn",
      };
    } else if (dimension === "health" && valueBasis === "per_100g" && nutrients.has(valueUnit)) {
      per100g[valueUnit] ??= value;
    }
  }
  return {
    name,
    ...(isEnvironmentNotApplicable(name) || Object.keys(perKg).length === 0
      ? { notApplicable: true as const }
      : {}),
    perKg,
    per100g,
  };
}

function studyDish(
  recipe: Recipe,
  view: Pick<RecipeView, "scores" | "comparablePriceNok">,
  cookedGrams: number | null,
  onSite: boolean,
): StudyDish {
  const { effectiveRecipe } = buildEffectiveRecipe(recipe, {
    recipesById: committedRecipesById,
    ingredientsById: committedIngredients,
  });
  const { resolvedMassLines } = resolveRecipeMassLines(effectiveRecipe, committedIngredients);
  const score = (dimension: string) => view.scores.find((s) => s.dimension === dimension);
  const shown = (dimension: string) => {
    const found = score(dimension);
    return found ? { value: round(found.value, 4), confidence: round(found.confidence, 3) } : null;
  };
  return {
    id: recipe.id,
    title: recipe.title,
    group: recipe.categories?.dishTypes?.[0] ?? "annet",
    servings: recipe.servings,
    lines: resolvedMassLines.map(({ ingredientId, grams }) => ({
      ingredientId,
      grams: round(grams, 3),
    })),
    cookedGrams,
    mainDish: isMainDish(recipe),
    onSite,
    app: {
      health: shown("health"),
      environment: shown("environment"),
      welfare: shown("welfare"),
      ethics: shown("ethics"),
      nokPerServing: view.comparablePriceNok ?? null,
      factors: Object.fromEntries(
        (score("environment")?.explanation.factors ?? [])
          .filter(({ value }) => value !== undefined)
          .map(({ label, value }) => [label, round(value!, 4)]),
      ),
    },
  };
}

/** Regner ut grunnlaget på nytt fra de committede filene. `extraIngredientIds` er varene i referanserettene. */
export function extractBasis(
  commit: string,
  frozenAt: string,
  extraIngredientIds: readonly string[],
): StudyBasis {
  const site = new Map(committedSiteRecipes().map((recipe) => [recipe.id, recipe]));
  const dishes: StudyDish[] = [];
  const meals: StudyDish[] = [];
  for (const recipe of corpus.map((item) => site.get(item.id) ?? item)) {
    const view = committedRecipeView(recipe);
    const weighed = recipe.portions?.review?.cookedGrams;
    const cooked = weighed ? (weighed.low + weighed.high) / 2 : null;
    dishes.push(studyDish(recipe, view, cooked, site.has(recipe.id)));
    const meal = isMainDish(recipe) ? primaryMealOf(recipe) : undefined;
    const additions = (meal && mealAdditions(recipe.portions, meal)) ?? [];
    if (additions.length === 0 || !view.wholeMeal) continue;
    const sides = additions.reduce((sum, { side, grams }) => {
      const { grams: portion, madeOf }: MealSide = MEAL_SIDES[side];
      return sum + (grams * portion) / (madeOf?.grams ?? grams);
    }, 0);
    meals.push(
      studyDish(
        withAdditions(recipe, additions),
        view.wholeMeal,
        cooked === null ? null : cooked + sides * recipe.servings,
        site.has(recipe.id),
      ),
    );
  }
  const ids = new Set([
    ...extraIngredientIds,
    ...[...dishes, ...meals].flatMap(({ lines }) => lines.map(({ ingredientId }) => ingredientId)),
  ]);
  return {
    frozenAt,
    commit,
    ingredients: Object.fromEntries([...ids].sort().map((id) => [id, studyIngredient(id)])),
    dishes: dishes.sort((a, b) => a.title.localeCompare(b.title, "nb")),
    meals: meals.sort((a, b) => a.title.localeCompare(b.title, "nb")),
  };
}
