import { recipeRatingStats } from "@etisk-mat/domain";
import type { EvidenceItem, IngredientCategory, Score, SourceType } from "@etisk-mat/domain";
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
  sourcedEnvironmentSources,
  sourcedIngredientName,
  sourcedNutritionPerServing,
  sourcedNutritionSource,
  sourcedRecipeScores,
} from "@/data/factual-nutrition";
import { exampleSourcedEvidenceByIngredientId } from "@/data/sourced-impact";

/** Gjør om kildemetadata til en attribusjons-SourceLike for miljødimensjonen. */
function toEnvironmentSourceLike(meta: {
  title: string;
  sourceType: string;
  publisher?: string;
}): SourceLike {
  return {
    title: meta.title,
    sourceType: meta.sourceType,
    publisher: meta.publisher,
    approvalStatus: "approved",
    allowedForDimensions: ["environment"],
  };
}

/** Distinkte miljøkilder som faktisk inngår i et sett ingrediensbevis (for attribusjon). */
function distinctEnvironmentSources(evidence: readonly EvidenceItem[]): SourceLike[] {
  const seen = new Set<string>();
  const out: SourceLike[] = [];
  for (const ev of evidence) {
    if (ev.dimension !== "environment" || !ev.source) continue;
    if (seen.has(ev.source.title)) continue;
    seen.add(ev.source.title);
    out.push(toEnvironmentSourceLike(ev.source));
  }
  return out;
}

/* Felles, serialiserbar visningsmodell for oppskrifter. Bygges server-side fra de
   validerte dataene + skåringsfunksjonene, og sendes til klientskjermene. */

export interface RecipeIngredientView {
  ingredientId: string;
  /** Utelatt (sammen med enheten) for linjer med uspesifisert mengde (ADR 0054). */
  displayQuantity?: number;
  displayUnit?: "g" | "ml" | "ts" | "ss" | "stk";
  /** Uspesifisert mengde: linjen vises uten mengde og porsjonsskaleres ikke (ADR 0054). */
  unspecifiedQuantity?: true;
  /** Seksjon i ingredienslisten, f.eks. «Tomatsaus» (ADR 0054). */
  section?: string;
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
  /** Kilder for miljøskåren (attribution-krav når miljøbevis er i bruk; kan være flere). */
  environmentSources: SourceLike[];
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
    // Kildebelagte bevis (P&N-miljø + Animalia-velferd for egg) der vi har dem; ellers tomt.
    const evidence = exampleSourcedEvidenceByIngredientId.get(ingredient.id) ?? [];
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
  // Attribution: krediter ALLE miljøkilder som faktisk inngår (P&N + AGRIBALYSE), avledet fra de
  // brukte bevisene (kildepolicy- og Etalab-lisenskrav).
  const environmentSources: SourceLike[] = recipeResult.environment
    ? distinctEnvironmentSources(resolved.flatMap((r) => r.evidence))
    : [];
  const ingredientViews: RecipeIngredientView[] = recipe.ingredients.map((line) => {
    const ingredient = ingredientById.get(line.ingredientId);
    return {
      ingredientId: line.ingredientId,
      displayQuantity: line.displayQuantity,
      displayUnit: line.displayUnit,
      unspecifiedQuantity: line.unspecifiedQuantity,
      section: line.section,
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
    environmentSources,
    energyLabel: null,
  };
}

function sourcedDemoView(): RecipeView {
  const { rows, energyLabel } = buildNutritionRows();
  const ingredientViews: RecipeIngredientView[] = sourcedDemoRecipe.ingredients.map((line) => ({
    ingredientId: line.ingredientId,
    displayQuantity: line.displayQuantity,
    displayUnit: line.displayUnit,
    unspecifiedQuantity: line.unspecifiedQuantity,
    section: line.section,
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
  // Attribution-krav (kildepolicyen + Etalab): krediter ALLE miljøkilder som inngår i demo-skåren
  // (P&N + AGRIBALYSE-økotoksisitet), avledet fra de faktisk brukte bevisene.
  const environmentSources: SourceLike[] = sourcedRecipeScores.environment
    ? sourcedEnvironmentSources.map(toEnvironmentSourceLike)
    : [];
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
    environmentSources,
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
