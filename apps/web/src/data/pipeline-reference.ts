import { z } from "zod";
import {
  AppliedAdaptation,
  applyFlowSheet,
  EvidenceItem,
  Ingredient,
  isAdaptedVersion,
  Recipe,
  RecipeCategories,
  RecipePortions,
  StepFlowSheet,
  type RecipeVersionStarts,
} from "@etisk-mat/domain";
import reference from "./pipeline-reference.generated.json";

/** En needs_review-oppskrift som admin kan godkjenne for publisering i appen (ADR 0082). */
export interface ReviewableRecipe {
  candidateId: string;
  /** Når arbeidet med denne versjonen begynte; en godkjenning fra før det gjelder ikke den. */
  versionStarts: RecipeVersionStarts;
  recipe: Recipe;
}

/**
 * Prod-trygg, synkron referansedata (committet, IKKE oppskrifter). Leses ved modul-init av den uendrede
 * skåringsstien (`pipelineRecipeView`), ingrediens-katalogen og admin-/redigeringsflatene.
 */
export interface PipelineReference {
  ingredientDrafts: Ingredient[];
  /** Admin-innlagte bevis (enter_data, ADR 0113) – union-es inn i bevis-oppslaget for web-skåringen. */
  adminEvidence: EvidenceItem[];
  /** Oppskrifter som venter på admins vurdering; vises kun når det finnes en godkjenning i Supabase. */
  reviewable: ReviewableRecipe[];
  /** Distinkte ingrediens-id-er brukt i de publiserte oppskriftene (ingrediens-katalogens kilde). */
  recipeIngredientIds: string[];
  /** Ingrediens-id-ene i oppskrifter til vurdering eller holdt tilbake av manglende ingrediensdata, og i tilpasningene. */
  pendingIngredientIds: string[];
  /** Kategoriene per oppskrift-id (#825). Databasen har dem ikke, se `withRecipeFileData`. */
  recipeCategories: ReadonlyMap<string, RecipeCategories>;
  /** Kildens ord om porsjonene og vurderingen av dem, per oppskrift-id (ADR 20270101-h4x4). */
  recipePortions: ReadonlyMap<string, RecipePortions>;
  /** Rekkefølgen i stegene, per oppskrift-id (ADR 20270101-6wx4). Følger med teksten den gjelder. */
  recipeStepFlows: ReadonlyMap<string, StepFlowSheet>;
  /** Hva som er tilpasset fra kilden, per oppskrift-id (ADR 20270102-vftf). */
  recipeAdaptations: ReadonlyMap<string, AppliedAdaptation>;
  /** Adressen til oppskriften en ny erstatter, per id på den nye (ADR 20270102-vftf). */
  replacedRecipes: ReadonlyMap<string, string>;
  /** Oppskriftene som er tatt ut av bruk: adressen per oppskrift-id (ADR 20270102-vftf). */
  withdrawnRecipes: ReadonlyMap<string, string>;
}

/** Gyldige verdier per oppskrift-id. En ugyldig verdi regnes som om den mangler. */
const byRecipeId = <T extends z.ZodType>(
  schema: T,
  raw: Record<string, unknown> = {},
): ReadonlyMap<string, z.infer<T>> =>
  new Map(
    Object.entries(raw).flatMap(([id, value]) => {
      const parsed = schema.safeParse(value);
      return parsed.success ? [[id, parsed.data as z.infer<T>] as const] : [];
    }),
  );

const stringsIn = (raw: unknown[] | undefined): string[] =>
  (raw ?? []).filter((value): value is string => typeof value === "string");

let cachedReference: PipelineReference | undefined;

/**
 * Synkron lesing av den committede referansedataen (`pipeline-reference.generated.json`). Inneholder
 * BEVISST ingen oppskrifter – kun prod-trygg referansedata som den frosne skåringsstien + katalogen +
 * admin-/redigeringsflatene leser ved modul-init. Validert mot domeneskjemaene (CLAUDE.md-prinsipp 3).
 */
export function loadPipelineReference(): PipelineReference {
  if (cachedReference) return cachedReference;
  const source = reference as {
    ingredientDrafts?: unknown[];
    adminEvidence?: unknown[];
    reviewable?: unknown[];
    recipeIngredientIds?: unknown[];
    pendingIngredientIds?: unknown[];
    recipeCategories?: Record<string, unknown>;
    recipePortions?: Record<string, unknown>;
    recipeStepFlows?: Record<string, unknown>;
    recipeAdaptations?: Record<string, unknown>;
    replacedRecipes?: Record<string, unknown>;
    withdrawnRecipes?: Record<string, unknown>;
  };
  const ingredientDrafts = (source.ingredientDrafts ?? []).flatMap((raw) => {
    const parsed = Ingredient.safeParse(raw);
    return parsed.success ? [parsed.data] : [];
  });
  const adminEvidence = (source.adminEvidence ?? []).flatMap((raw) => {
    const parsed = EvidenceItem.safeParse(raw);
    return parsed.success ? [parsed.data] : [];
  });
  const reviewable = (source.reviewable ?? []).flatMap((raw) => {
    if (typeof raw !== "object" || raw === null) return [];
    const entry = raw as Partial<
      Record<"candidateId" | "sourceRefetchedAt" | "reworkStartedAt" | "recipe", unknown>
    >;
    if (typeof entry.candidateId !== "string") return [];
    const parsed = Recipe.safeParse(entry.recipe);
    if (!parsed.success) return [];
    return [
      {
        candidateId: entry.candidateId,
        versionStarts: {
          ...(typeof entry.sourceRefetchedAt === "string"
            ? { sourceRefetchedAt: entry.sourceRefetchedAt }
            : {}),
          ...(typeof entry.reworkStartedAt === "string"
            ? { reworkStartedAt: entry.reworkStartedAt }
            : {}),
        },
        recipe: parsed.data,
      },
    ];
  });
  cachedReference = {
    ingredientDrafts,
    adminEvidence,
    reviewable,
    recipeIngredientIds: stringsIn(source.recipeIngredientIds),
    pendingIngredientIds: stringsIn(source.pendingIngredientIds),
    recipeCategories: byRecipeId(RecipeCategories, source.recipeCategories),
    recipePortions: byRecipeId(RecipePortions, source.recipePortions),
    recipeStepFlows: byRecipeId(StepFlowSheet, source.recipeStepFlows),
    recipeAdaptations: byRecipeId(AppliedAdaptation, source.recipeAdaptations),
    replacedRecipes: byRecipeId(z.string().min(1), source.replacedRecipes),
    withdrawnRecipes: byRecipeId(z.string().min(1), source.withdrawnRecipes),
  };
  return cachedReference;
}

/** Stegene med rekkefølgen fra fila, når teksten er den samme. En eldre eller redigert fremgangsmåte står urørt. */
export function withStepFlow(recipe: Recipe, sheet: StepFlowSheet | undefined): Recipe {
  if (!sheet || !recipe.structuredSteps) return recipe;
  const applied = applyFlowSheet(recipe.structuredSteps, sheet);
  return "steps" in applied ? { ...recipe, structuredSteps: applied.steps } : recipe;
}

/** Tilpasningen følger bare den tilpassede versjonen. Databasen har den gamle til redaktøren tar i bruk den nye. */
export function withRecipeAdaptation(
  recipe: Recipe,
  adaptation: AppliedAdaptation | undefined,
): Recipe {
  return adaptation && isAdaptedVersion(recipe, adaptation) ? { ...recipe, adaptation } : recipe;
}

/**
 * Legger kategoriene (#825) og vurderingen av porsjonene på oppskrifter fra databasen. Fasiten er oppskriftsfila, og
 * databasen lagrer dem ikke, så en rettelse gjelder fra neste utrulling, uten migrasjon eller «Gjør synlig». Vurderingen
 * sier hvilket antall porsjoner den gjelder, så den blandes ikke med en eldre versjon i databasen. Rekkefølgen i stegene
 * legges på samme måte, men bare når teksten er den samme.
 */
export function withRecipeFileData(recipes: readonly Recipe[]): Recipe[] {
  const { recipeCategories, recipePortions, recipeStepFlows, recipeAdaptations } =
    loadPipelineReference();
  return recipes.map((stored) => {
    const id = stored.externalId ?? stored.id;
    const recipe = withRecipeAdaptation(
      withStepFlow(stored, recipeStepFlows.get(id)),
      recipeAdaptations.get(id),
    );
    const categories = recipeCategories.get(id);
    const portions = recipePortions.get(id);
    if (!categories && !portions) return recipe;
    return { ...recipe, ...(categories ? { categories } : {}), ...(portions ? { portions } : {}) };
  });
}

/**
 * Adressene til oppskriftene som er erstattet: den nye er synlig, så den gamle skal ikke vises. Før det står den gamle, så
 * utvalget aldri får et hull.
 */
export function replacedRecipeSlugs(
  visible: readonly Pick<Recipe, "id" | "externalId">[],
  { replacedRecipes }: Pick<PipelineReference, "replacedRecipes"> = loadPipelineReference(),
): string[] {
  return visible.flatMap(({ id, externalId }) => replacedRecipes.get(externalId ?? id) ?? []);
}
