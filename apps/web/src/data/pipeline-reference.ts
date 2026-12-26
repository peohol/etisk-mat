import { EvidenceItem, Ingredient, Recipe } from "@etisk-mat/domain";
import reference from "./pipeline-reference.generated.json";

/** En needs_review-oppskrift som admin kan godkjenne for publisering i appen (ADR 0082). */
export interface ReviewableRecipe {
  candidateId: string;
  /** Når kilden ble hentet på nytt; en godkjenning fra før det gjelder ikke denne versjonen. */
  sourceRefetchedAt?: string;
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
  /** Ingrediens-id-ene i oppskrifter til vurdering eller holdt tilbake av manglende ingrediensdata. */
  pendingIngredientIds: string[];
}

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
    const entry = raw as { candidateId?: unknown; sourceRefetchedAt?: unknown; recipe?: unknown };
    if (typeof entry.candidateId !== "string") return [];
    const parsed = Recipe.safeParse(entry.recipe);
    if (!parsed.success) return [];
    return [
      {
        candidateId: entry.candidateId,
        ...(typeof entry.sourceRefetchedAt === "string"
          ? { sourceRefetchedAt: entry.sourceRefetchedAt }
          : {}),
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
  };
  return cachedReference;
}
