import type { CatalogReadiness } from "@etisk-mat/domain";
import { loadCatalogReadiness, type CatalogReadinessLookup } from "@etisk-mat/repository";
import { findPipelineDir, type PipelineCandidateView } from "./pipeline-admin";
import { publishedRecipeViews } from "@/lib/recipe-data";

/**
 * «Synlighet i katalogen» for admin (ADR 0172). En oppskrift kan være `published` i pipeline-køen
 * (committet) UTEN å være synlig i den live katalogen: katalogen leses live fra Supabase, og databasen
 * seedes i dag kun av en manuell workflow. Disse hjelperne finner den mellomtilstanden, så admin kan
 * gjøre oppskriften synlig med ett klikk.
 *
 * «Live» = FAKTISK i Supabase (finnes blant `publishedRecipeViews()`), ikke bare `published` i fila.
 */

export interface CatalogVisibility {
  /** Er oppskriften klar for katalogen, eller hva venter den på (ADR 0157, #775)? */
  status: CatalogReadiness["status"];
  /** Underoppskriftene som må bli klare først. */
  waitingFor: string[];
  /** Underoppskriftene som blir synlige sammen med den. */
  includes: string[];
  /** Er oppskriften faktisk synlig i den live katalogen (Supabase) nå? */
  isLive: boolean;
}

/** Slår opp synligheten for ÉN oppskrift (fixture-id). Degraderer trygt uten Supabase/allowlist. */
export async function loadCatalogVisibility(recipeFixtureId: string): Promise<CatalogVisibility> {
  const { readinessOf, titleOf } = loadCatalogReadiness(findPipelineDir());
  const readiness = readinessOf(recipeFixtureId);
  const liveRecipeIds = new Set((await publishedRecipeViews()).map((view) => view.id));
  return {
    status: readiness.status,
    waitingFor: subRecipesBlocking(readiness).map(titleOf),
    includes:
      readiness.status === "ready"
        ? readiness.recipeIds
            .filter((id) => id !== recipeFixtureId && !liveRecipeIds.has(id))
            .map(titleOf)
        : [],
    isLive: liveRecipeIds.has(recipeFixtureId),
  };
}

const subRecipesBlocking = (readiness: CatalogReadiness): string[] =>
  readiness.status === "waiting_for_sub_recipe" ? readiness.waitingFor : [];

export interface PublishedNotLiveRecipe {
  /** Kandidat-id (rute til vurderings-/detaljsiden der «gjør synlig»-knappen bor). */
  candidateId: string;
  /** Oppskriftens id, den samme som når den er synlig. */
  recipeId: string;
  title: string;
  /** Underoppskriftene som må bli klare før den kan gjøres synlig (#775). Tom når ingen gjør det. */
  waitingFor: string[];
}

/**
 * Rene filtreringen (testbar uten Supabase): pipeline-kandidater som selv er klare for katalogen, men
 * IKKE live i DB ennå. Dette er oppskriftene «gjør synlig»-knappen finnes for, når `waitingFor` er tom.
 */
export function selectPublishedNotLive(
  candidates: readonly PipelineCandidateView[],
  { readinessOf, titleOf }: CatalogReadinessLookup,
  liveRecipeIds: ReadonlySet<string>,
): PublishedNotLiveRecipe[] {
  return candidates.flatMap(({ id, status, recipeId }) => {
    if (status !== "published" || recipeId === undefined || liveRecipeIds.has(recipeId)) return [];
    const readiness = readinessOf(recipeId);
    if (readiness.status !== "ready" && readiness.status !== "waiting_for_sub_recipe") return [];
    return [
      {
        candidateId: id,
        recipeId,
        title: titleOf(recipeId),
        waitingFor: subRecipesBlocking(readiness).map(titleOf),
      },
    ];
  });
}
