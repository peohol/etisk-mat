import { recipeRatingStats } from "@etisk-mat/domain";
import type { EvidenceItem, Ingredient, IngredientCategory, Recipe, Score, SourceType } from "@etisk-mat/domain";
import { recipeScoresV1 } from "@etisk-mat/scoring";
import type { RecipeScoresV1Result } from "@etisk-mat/scoring";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { scoreState } from "@etisk-mat/ui";
import type { NutritionRow, SourceLike } from "@etisk-mat/ui";
import type { RecipeCardChip } from "@/components/RecipeCard";
import { ratingForRecipe } from "@/data/ratings";
import { pipelineEnvironmentEvidenceByIngredientId } from "@/data/sourced-impact";
import { loadPublishedPipelineData } from "@/data/published-recipes";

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
  /** ISO-tidsstempel for sist endring (publisering = siste oppdatering). Vises som «Sist oppdatert». */
  updatedAt: string;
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

/** Animalske ingredienskategorier (for å utlede Vegansk/Vegetarisk fra rettens ingredienser). */
const ANIMAL_CATEGORIES: ReadonlySet<IngredientCategory> = new Set<IngredientCategory>([
  "kjøtt",
  "fisk_skalldyr",
  "egg",
  "meieri",
]);
const VEGETARIAN_ANIMAL_CATEGORIES: ReadonlySet<IngredientCategory> = new Set<IngredientCategory>([
  "egg",
  "meieri",
]);

/**
 * Utleder Vegansk/Vegetarisk fra ingrediensenes KATEGORIER (matvaretabellen-korpuset bærer kategori,
 * ikke diett-flagg). Ingen animalske ingredienser → Vegansk; kun egg/meieri → Vegetarisk; ellers ingen.
 */
function deriveDietChipsFromCategories(categories: IngredientCategory[]): RecipeCardChip[] {
  if (categories.length === 0) return [];
  const animal = categories.filter((category) => ANIMAL_CATEGORIES.has(category));
  if (animal.length === 0) return [{ kind: "neutral", icon: "leaf", label: "Vegansk" }];
  if (animal.every((category) => VEGETARIAN_ANIMAL_CATEGORIES.has(category))) {
    return [{ kind: "neutral", icon: "leaf", label: "Vegetarisk" }];
  }
  return [];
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

const SOURCE_TYPE_FALLBACK: SourceType = "manual_entry";

/** Matvaretabellen-korpuset (id → ingrediens) for navn/kategori/standardvekt i visningen. */
const mvtIngredientById = new Map<string, Ingredient>(
  matvaretabellenImport.ingredients.map((ingredient) => [ingredient.id, ingredient]),
);

/** Helse-bevis (Matvaretabellen) per ingrediens-id, for skåring i visningen. */
const mvtHealthEvidenceByIngredientId = new Map<string, EvidenceItem[]>();
for (const item of matvaretabellenImport.evidence as EvidenceItem[]) {
  if (item.subjectType !== "ingredient" || item.dimension !== "health" || !item.subjectId) continue;
  const list = mvtHealthEvidenceByIngredientId.get(item.subjectId) ?? [];
  list.push(item);
  mvtHealthEvidenceByIngredientId.set(item.subjectId, list);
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

function toSourceLike(source: { title: string; sourceType?: string; notes?: string }): SourceLike {
  return {
    title: source.title,
    sourceType: source.sourceType ?? SOURCE_TYPE_FALLBACK,
    notes: source.notes,
  };
}

/**
 * Visningsmodell for en PUBLISERT pipeline-oppskrift (ADR 0070). Ingredienser slås opp i
 * Matvaretabellen-korpuset; skårene beregnes på nytt med de godkjente *-recipe@1.0.0-formlene over
 * helse- (Matvaretabellen) og miljøbevis (Poore & Nemecek m.fl.), nøyaktig som pipelinen gjorde det.
 */
function pipelineRecipeView(recipe: Recipe): RecipeView {
  const distinctIds = [...new Set(recipe.ingredients.map((line) => line.ingredientId))];
  const ingredientsById = new Map<string, Ingredient>();
  const evidenceByIngredientId = new Map<string, EvidenceItem[]>();
  for (const id of distinctIds) {
    const ingredient = mvtIngredientById.get(id);
    if (ingredient) ingredientsById.set(id, ingredient);
    evidenceByIngredientId.set(id, [
      ...(mvtHealthEvidenceByIngredientId.get(id) ?? []),
      ...(pipelineEnvironmentEvidenceByIngredientId.get(id) ?? []),
    ]);
  }
  const recipeResult = recipeScoresV1({ recipe, ingredientsById, evidenceByIngredientId });
  const scores = scoresFromRecipeResult(recipeResult);
  const environmentSources: SourceLike[] = recipeResult.environment
    ? distinctEnvironmentSources(distinctIds.flatMap((id) => evidenceByIngredientId.get(id) ?? []))
    : [];
  const ingredientViews: RecipeIngredientView[] = recipe.ingredients.map((line) => {
    const ingredient = ingredientsById.get(line.ingredientId);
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
  // Diett-merker fra kategoriene – kun når ALLE ingrediensene er kjent (ellers usikkert).
  const categories = distinctIds.map((id) => ingredientsById.get(id)?.category);
  const dietChips = categories.some((c) => c === undefined)
    ? []
    : deriveDietChipsFromCategories(categories as IngredientCategory[]);
  return {
    id: recipe.id,
    slug: recipe.slug,
    title: recipe.title,
    description: recipe.description,
    updatedAt: recipe.updatedAt,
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
    priceSource: null,
    dietChips,
    rating: ratingView(recipe.id),
    scores,
    nutritionRows: null,
    nutritionSource: null,
    environmentSources,
    energyLabel: null,
  };
}

/** Alle PUBLISERTE oppskrifter fra pipeline-køen (ADR 0070) som visningsmodell. */
export const recipeViews: RecipeView[] = loadPublishedPipelineData().recipes.map(pipelineRecipeView);

export function recipeViewBySlug(slug: string): RecipeView | undefined {
  return recipeViews.find((view) => view.slug === slug);
}
