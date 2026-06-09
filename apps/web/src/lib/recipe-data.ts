import type { IngredientCategory, Score, SourceType } from "@etisk-mat/domain";
import { scoreRecipe } from "@etisk-mat/scoring";
import type { NutrientUnit, ResolvedRecipeIngredient } from "@etisk-mat/scoring";
import { scoreState } from "@etisk-mat/ui";
import type { NutritionRow, SourceLike } from "@etisk-mat/ui";
import type { RecipeCardChip } from "@/components/RecipeCard";
import { recipes } from "@/data/recipes";
import { ingredients } from "@/data/ingredients";
import {
  sourcedDemoRecipe,
  sourcedIngredientName,
  sourcedNutritionPerServing,
  sourcedNutritionSource,
} from "@/data/factual-nutrition";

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

export interface RecipeView {
  id: string;
  slug: string;
  title: string;
  description?: string;
  servings: number;
  tags: string[];
  ingredients: RecipeIngredientView[];
  steps: string[];
  source: SourceLike;
  scores: Score[];
  /** Faktabaserte per-porsjon-næringsrader (kun der vi har kildebelagte tall). */
  nutritionRows: NutritionRow[] | null;
  nutritionSource: SourceLike | null;
  energyLabel: string | null;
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

function resolveExampleIngredients(
  items: (typeof recipes)[number]["ingredients"],
): ResolvedRecipeIngredient[] {
  return items.map((recipeIngredient) => {
    const ingredient = ingredientById.get(recipeIngredient.ingredientId);
    if (!ingredient) {
      throw new Error(`Ukjent ingrediens i eksempeldata: ${recipeIngredient.ingredientId}`);
    }
    return { recipeIngredient, ingredient, evidence: [] };
  });
}

/** Avledede tilstandsmerker (chips) for en oppskrift, basert på tilgjengelig data. */
export function deriveLabels(view: RecipeView): RecipeCardChip[] {
  const cardScores = ["health", "environment", "price", "ethics", "hedonism"].map((dimension) =>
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
  const scores = scoreRecipe({ recipe, ingredients: resolved });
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
    tags: recipe.tags,
    ingredients: ingredientViews,
    steps: recipe.steps,
    source: toSourceLike(recipe.source),
    scores,
    nutritionRows: null,
    nutritionSource: null,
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
  return {
    id: sourcedDemoRecipe.id,
    slug: sourcedDemoRecipe.slug,
    title: sourcedDemoRecipe.title,
    description: sourcedDemoRecipe.description,
    servings: sourcedDemoRecipe.servings,
    tags: sourcedDemoRecipe.tags,
    ingredients: ingredientViews,
    steps: sourcedDemoRecipe.steps,
    source: toSourceLike(sourcedDemoRecipe.source),
    scores: [],
    nutritionRows: rows,
    nutritionSource,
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
