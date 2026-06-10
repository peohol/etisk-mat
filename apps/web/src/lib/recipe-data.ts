import { recipeRatingStats } from "@etisk-mat/domain";
import type { IngredientCategory, Score, SourceType } from "@etisk-mat/domain";
import { recipeScoresV1 } from "@etisk-mat/scoring";
import type { NutrientUnit, RecipeScoresV1Result, ResolvedRecipeIngredient } from "@etisk-mat/scoring";
import { scoreState } from "@etisk-mat/ui";
import type { NutritionRow, SourceLike } from "@etisk-mat/ui";
import type { RecipeCardChip } from "@/components/RecipeCard";
import { recipes } from "@/data/recipes";
import { ingredients } from "@/data/ingredients";
import { ratingForRecipe } from "@/data/ratings";
import {
  sourcedDemoRecipe,
  sourcedIngredientName,
  sourcedNutritionPerServing,
  sourcedNutritionSource,
  sourcedEnvironmentSource,
  sourcedRecipeScores,
} from "@/data/factual-nutrition";
import {
  exampleEnvironmentEvidenceByIngredientId,
  pooreNemecekSourceMeta,
} from "@/data/sourced-impact";

/* Felles, serialiserbar visningsmodell for oppskrifter. Bygges server-side fra de
   validerte dataene + skåringsfunksjonene, og sendes til klientskjermene. */

export interface RecipeIngredientView {
  ingredientId: string;
  displayQuantity: number;
  displayUnit: "g" | "ml" | "ts" | "ss" | "stk";
  note?: string;
  optional: boolean;
  name: string;
  slug?: string;
  gramPerPiece?: number;
  category: IngredientCategory;
}

export interface RecipeRatingView {
  average: number;
  count: number;
  distribution: number[];
}

export interface RecipeView {
  id: string;
  slug: string;
  title: string;
  description?: string;
  servings: number;
  totalTimeMinutes?: number;
  pricePerServingNok?: number;
  tags: string[];
  ingredients: RecipeIngredientView[];
  equipment: string[];
  preparationSteps: string[];
  cookingSteps: string[];
  steps: string[];
  source: SourceLike;
  priceSource: SourceLike | null;
  dietChips: RecipeCardChip[];
  rating?: RecipeRatingView;
  scores: Score[];
  /** Faktabaserte per-porsjon-næringsrader (kun der vi har kildebelagte tall). */
  nutritionRows: NutritionRow[] | null;
  nutritionSource: SourceLike | null;
  /** Kilde for miljøskåren (attribution-krav når miljøbevis er i bruk). */
  environmentSource: SourceLike | null;
  energyLabel: string | null;
}

/** Priskilde for grovt anslag (kandidat – ikke godkjent for publisering). */
const PRICE_SOURCE: SourceLike = {
  title: "Prisanslag (kjedeutvalg)",
  sourceType: "other",
  approvalStatus: "candidate",
  notes: "Grovt anslag, varierer med butikk og sesong. Eksempeldata.",
};

/** Utleder kosthold-tagger (Vegansk/Vegetarisk/Glutenfri) fra ingrediensenes diett-flagg. */
function deriveDietChips(ingredientIds: string[]): RecipeCardChip[] {
  const diets = ingredientIds.map((id) => ingredientById.get(id)?.diet);
  if (diets.length === 0 || diets.some((diet) => diet === undefined)) return [];
  const all = (pick: (d: NonNullable<(typeof diets)[number]>) => boolean) =>
    diets.every((diet) => diet !== undefined && pick(diet));
  const chips: RecipeCardChip[] = [];
  if (all((d) => d.vegansk)) chips.push({ kind: "neutral", icon: "leaf", label: "Vegansk" });
  else if (all((d) => d.vegetarisk)) chips.push({ kind: "neutral", icon: "leaf", label: "Vegetarisk" });
  if (all((d) => d.glutenfri)) chips.push({ kind: "neutral", label: "Glutenfri" });
  return chips;
}

/** Kort-metadata (tid + pris) under tittelen. Porsjoner vises bevisst ikke (justeres fleksibelt). */
export function recipeCardMeta(view: {
  totalTimeMinutes?: number;
  pricePerServingNok?: number;
}): { icon: "clock" | "price"; label: string }[] {
  const meta: { icon: "clock" | "price"; label: string }[] = [];
  if (view.totalTimeMinutes != null) meta.push({ icon: "clock", label: `${view.totalTimeMinutes} min` });
  if (view.pricePerServingNok != null)
    meta.push({ icon: "price", label: `ca. ${view.pricePerServingNok} kr` });
  return meta;
}

function ratingView(recipeId: string): RecipeRatingView | undefined {
  const rating = ratingForRecipe(recipeId);
  if (!rating) return undefined;
  const { count, average } = recipeRatingStats(rating);
  return { average, count, distribution: [...rating.distribution] };
}

const ingredientById = new Map(ingredients.map((ingredient) => [ingredient.id, ingredient]));

const SOURCE_TYPE_FALLBACK: SourceType = "manual_entry";

/** Per-porsjon-næringsrader (label + verdi), i rekkefølgen et norsk næringsinnhold listes. */
const NUTRIENT_ROWS: { unit: NutrientUnit; label: string; indent?: boolean }[] = [
  { unit: "g_protein", label: "Protein" },
  { unit: "g_fat", label: "Fett" },
  { unit: "g_saturated_fat", label: "– herav mettet", indent: true },
  { unit: "g_carbohydrate", label: "Karbohydrat" },
  { unit: "g_sugar", label: "– herav sukker", indent: true },
  { unit: "g_fiber", label: "Fiber" },
  { unit: "g_salt", label: "Salt" },
];

function grams(value: number): string {
  return `${Number(value.toFixed(1)).toLocaleString("nb-NO")} g`;
}

/**
 * Plukker de beregnede rett-skårene ut som flat liste for visning. Skårer uten reelt grunnlag
 * vises IKKE (de skal fremstå som «ikke vurdert», ikke som en gulv-verdi): dyrevelferd må ha brukt
 * bevis, og etikk må ha confidence > 0 (etikkens evidenceIds er tom by design – bevisene ligger hos
 * delskårene, så confidence er riktig gate der).
 */
function scoresFromRecipeResult(result: RecipeScoresV1Result): Score[] {
  const scores: Score[] = [];
  if (result.health) scores.push(result.health);
  if (result.environment) scores.push(result.environment);
  if (result.welfare.applicable && result.welfare.score.explanation.evidenceIds.length > 0) {
    scores.push(result.welfare.score);
  }
  if (result.ethics && result.ethics.confidence > 0) scores.push(result.ethics);
  return scores;
}

function resolveExampleIngredients(
  items: (typeof recipes)[number]["ingredients"],
): ResolvedRecipeIngredient[] {
  return items.map((recipeIngredient) => {
    const ingredient = ingredientById.get(recipeIngredient.ingredientId);
    if (!ingredient) {
      throw new Error(`Ukjent ingrediens i eksempeldata: ${recipeIngredient.ingredientId}`);
    }
    // Kildebelagte miljøbevis (Poore & Nemecek) der vi har dem for ingrediensen; ellers tomt.
    const evidence = exampleEnvironmentEvidenceByIngredientId.get(ingredient.id) ?? [];
    return { recipeIngredient, ingredient, evidence };
  });
}

/** Avledede tilstandsmerker (chips) for en oppskrift, basert på tilgjengelig data. */
export function deriveLabels(view: RecipeView): RecipeCardChip[] {
  const cardScores = ["health", "environment", "price", "ethics"].map((dimension) =>
    scoreState(view.scores.find((s) => s.dimension === dimension)),
  );
  const allUnscored = cardScores.every((s) => s.kind === "unscored");
  if (allUnscored && !view.nutritionRows) {
    return [{ kind: "missing", icon: "missing", label: "Ikke vurdert ennå" }];
  }
  const labels: RecipeCardChip[] = [];
  if (view.nutritionRows) labels.push({ kind: "data", icon: "sourced", label: "Kildebelagt næring" });
  const anyPrelim = cardScores.some((s) => s.kind === "preliminary");
  if (anyPrelim) labels.push({ kind: "warn", icon: "info", label: "Delvis beregnet" });
  const envState = scoreState(view.scores.find((s) => s.dimension === "environment"));
  if (envState.kind !== "scored") labels.push({ kind: "missing", icon: "leaf", label: "Mangler miljødata" });
  return labels;
}

function buildNutritionRows(): { rows: NutritionRow[]; energyLabel: string | null } {
  const rows: NutritionRow[] = [];
  for (const row of NUTRIENT_ROWS) {
    const entry = sourcedNutritionPerServing.nutrientsPerServing[row.unit];
    if (!entry) continue;
    rows.push({ label: row.label, value: grams(entry.gramsPerServing), indent: row.indent });
  }
  const kcal = sourcedNutritionPerServing.energyPerServing.kcal;
  const energyLabel = kcal ? `${Math.round(kcal.amountPerServing)} kcal` : null;
  if (energyLabel) rows.unshift({ label: "Energi", value: energyLabel });
  return { rows, energyLabel };
}

function toSourceLike(source: { title: string; sourceType?: string; notes?: string }): SourceLike {
  return {
    title: source.title,
    sourceType: source.sourceType ?? SOURCE_TYPE_FALLBACK,
    notes: source.notes,
  };
}

function exampleRecipeView(recipe: (typeof recipes)[number]): RecipeView {
  const resolved = resolveExampleIngredients(recipe.ingredients);
  // Godkjent metodikk (*-recipe@1.0.0): eksempelingrediensene mangler bevis, så skårene blir
  // null/not_applicable og vises ærlig som «ikke vurdert» (vedtak: retten vises uansett).
  const recipeResult = recipeScoresV1({
    recipe,
    ingredientsById: new Map(resolved.map((r) => [r.ingredient.id, r.ingredient] as const)),
    evidenceByIngredientId: new Map(resolved.map((r) => [r.ingredient.id, r.evidence] as const)),
  });
  const scores = scoresFromRecipeResult(recipeResult);
  // Attribution: krediter Poore & Nemecek når miljøskåren faktisk vises (kildepolicy-krav).
  const environmentSource: SourceLike | null =
    recipeResult.environment && pooreNemecekSourceMeta
      ? {
          title: pooreNemecekSourceMeta.title,
          sourceType: pooreNemecekSourceMeta.sourceType,
          publisher: pooreNemecekSourceMeta.publisher,
          approvalStatus: "approved",
          allowedForDimensions: ["environment"],
        }
      : null;
  const ingredientViews: RecipeIngredientView[] = recipe.ingredients.map((line) => {
    const ingredient = ingredientById.get(line.ingredientId);
    return {
      ingredientId: line.ingredientId,
      displayQuantity: line.displayQuantity,
      displayUnit: line.displayUnit,
      note: line.note,
      optional: line.optional,
      name: ingredient?.canonicalName ?? line.ingredientId,
      slug: ingredient?.slug,
      gramPerPiece: ingredient?.gramPerPiece,
      category: ingredient?.category ?? "annet",
    };
  });
  return {
    id: recipe.id,
    slug: recipe.slug,
    title: recipe.title,
    description: recipe.description,
    servings: recipe.servings,
    totalTimeMinutes: recipe.totalTimeMinutes,
    pricePerServingNok: recipe.pricePerServingNok,
    tags: recipe.tags,
    ingredients: ingredientViews,
    equipment: recipe.equipment,
    preparationSteps: recipe.preparationSteps,
    cookingSteps: recipe.cookingSteps,
    steps: recipe.steps,
    source: toSourceLike(recipe.source),
    priceSource: recipe.pricePerServingNok != null ? PRICE_SOURCE : null,
    dietChips: deriveDietChips(recipe.ingredients.map((line) => line.ingredientId)),
    rating: ratingView(recipe.id),
    scores,
    nutritionRows: null,
    nutritionSource: null,
    environmentSource,
    energyLabel: null,
  };
}

function sourcedDemoView(): RecipeView {
  const { rows, energyLabel } = buildNutritionRows();
  const ingredientViews: RecipeIngredientView[] = sourcedDemoRecipe.ingredients.map((line) => ({
    ingredientId: line.ingredientId,
    displayQuantity: line.displayQuantity,
    displayUnit: line.displayUnit,
    note: line.note,
    optional: line.optional,
    name: sourcedIngredientName(line.ingredientId),
    category: "annet",
  }));
  const nutritionSource: SourceLike | null = sourcedNutritionSource
    ? {
        title: sourcedNutritionSource.title,
        sourceType: sourcedNutritionSource.sourceType,
        publisher: sourcedNutritionSource.publisher,
        approvalStatus: "approved",
        allowedForDimensions: ["nutrition"],
      }
    : null;
  // Attribution-krav (kildepolicyen): miljøskåren kommer fra Poore & Nemecek og skal krediteres.
  const environmentSource: SourceLike | null =
    sourcedRecipeScores.environment && sourcedEnvironmentSource
      ? {
          title: sourcedEnvironmentSource.title,
          sourceType: sourcedEnvironmentSource.sourceType,
          publisher: sourcedEnvironmentSource.publisher,
          approvalStatus: "approved",
          allowedForDimensions: ["environment"],
        }
      : null;
  return {
    id: sourcedDemoRecipe.id,
    slug: sourcedDemoRecipe.slug,
    title: sourcedDemoRecipe.title,
    description: sourcedDemoRecipe.description,
    servings: sourcedDemoRecipe.servings,
    totalTimeMinutes: sourcedDemoRecipe.totalTimeMinutes,
    pricePerServingNok: sourcedDemoRecipe.pricePerServingNok,
    tags: sourcedDemoRecipe.tags,
    ingredients: ingredientViews,
    equipment: sourcedDemoRecipe.equipment,
    preparationSteps: sourcedDemoRecipe.preparationSteps,
    cookingSteps: sourcedDemoRecipe.cookingSteps,
    steps: sourcedDemoRecipe.steps,
    source: toSourceLike(sourcedDemoRecipe.source),
    priceSource: sourcedDemoRecipe.pricePerServingNok != null ? PRICE_SOURCE : null,
    dietChips: deriveDietChips(sourcedDemoRecipe.ingredients.map((line) => line.ingredientId)),
    rating: ratingView(sourcedDemoRecipe.id),
    // Rettens skårer etter godkjent metodikk – helse har reelt Matvaretabellen-grunnlag.
    scores: scoresFromRecipeResult(sourcedRecipeScores),
    nutritionRows: rows,
    nutritionSource,
    environmentSource,
    energyLabel,
  };
}

/** Alle oppskrifter som visningsmodell (to eksempel + én faktabasert demo). */
export const recipeViews: RecipeView[] = [
  ...recipes.map(exampleRecipeView),
  sourcedDemoView(),
];

export function recipeViewBySlug(slug: string): RecipeView | undefined {
  return recipeViews.find((view) => view.slug === slug);
}
