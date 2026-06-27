import { EvidenceItem, Ingredient, Recipe } from "@etisk-mat/domain";
import generated from "./published-recipes.generated.json";

/**
 * Publiserte oppskrifter for web-visningen (ADR 0070/0071). Dataene BAKES inn som et bundlet
 * JSON-modul (`published-recipes.generated.json`, generert av `scripts/sync-published-recipes.mjs`
 * fra `data/pipeline/`), i stedet for å leses fra filsystemet i runtime – det fungerer ikke i Vercels
 * serverless-funksjoner, så dynamiske ruter (oppskriftsliste/-detalj) fikk en tom liste der.
 *
 * Kjør `pnpm --filter @etisk-mat/web sync:recipes` og commit den genererte fila når en ny oppskrift
 * publiseres.
 */

/** En needs_review-oppskrift som admin kan godkjenne for publisering i appen (ADR 0082). */
export interface ReviewableRecipe {
  candidateId: string;
  recipe: Recipe;
}

export interface PublishedPipelineData {
  recipes: Recipe[];
  ingredientDrafts: Ingredient[];
  /** Oppskrifter som venter på admins vurdering; vises kun når det finnes en godkjenning i Supabase. */
  reviewable: ReviewableRecipe[];
  /** Admin-innlagte bevis (enter_data, ADR 0113) – union-es inn i bevis-oppslaget for web-skåringen. */
  adminEvidence: EvidenceItem[];
}

let cached: PublishedPipelineData | undefined;

export function loadPublishedPipelineData(): PublishedPipelineData {
  if (cached) return cached;
  const source = generated as {
    recipes?: unknown[];
    ingredientDrafts?: unknown[];
    reviewable?: unknown[];
    adminEvidence?: unknown[];
  };
  const recipes = (source.recipes ?? []).flatMap((raw) => {
    const parsed = Recipe.safeParse(raw);
    return parsed.success && parsed.data.status === "published" ? [parsed.data] : [];
  });
  const ingredientDrafts = (source.ingredientDrafts ?? []).flatMap((raw) => {
    const parsed = Ingredient.safeParse(raw);
    return parsed.success ? [parsed.data] : [];
  });
  const reviewable = (source.reviewable ?? []).flatMap((raw) => {
    if (typeof raw !== "object" || raw === null) return [];
    const entry = raw as { candidateId?: unknown; recipe?: unknown };
    if (typeof entry.candidateId !== "string") return [];
    const parsed = Recipe.safeParse(entry.recipe);
    return parsed.success ? [{ candidateId: entry.candidateId, recipe: parsed.data }] : [];
  });
  const adminEvidence = (source.adminEvidence ?? []).flatMap((raw) => {
    const parsed = EvidenceItem.safeParse(raw);
    return parsed.success ? [parsed.data] : [];
  });
  cached = { recipes, ingredientDrafts, reviewable, adminEvidence };
  return cached;
}
