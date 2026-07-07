import { loadLiveCatalogAllowlist } from "@etisk-mat/repository";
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
  /** Står oppskriften på den committede live-katalog-allowlisten (ADR 0157)? */
  isAllowlisted: boolean;
  /** Er oppskriften faktisk synlig i den live katalogen (Supabase) nå? */
  isLive: boolean;
}

/** Slår opp synligheten for ÉN oppskrift (fixture-id). Degraderer trygt uten Supabase/allowlist. */
export async function loadCatalogVisibility(recipeFixtureId: string): Promise<CatalogVisibility> {
  const allowlist = loadLiveCatalogAllowlist(findPipelineDir());
  const views = await publishedRecipeViews();
  const liveRecipeIds = new Set(views.map((view) => view.id));
  return {
    isAllowlisted: allowlist.has(recipeFixtureId),
    isLive: liveRecipeIds.has(recipeFixtureId),
  };
}

export interface PublishedNotLiveRecipe {
  /** Kandidat-id (rute til vurderings-/detaljsiden der «gjør synlig»-knappen bor). */
  candidateId: string;
  title: string;
}

/**
 * Rene filtreringen (testbar uten Supabase): pipeline-kandidater som er `published` OG allowlistet, men
 * IKKE live i DB ennå. Dette er nettopp oppskriftene «gjør synlig»-knappen finnes for.
 */
export function selectPublishedNotLive(
  candidates: readonly PipelineCandidateView[],
  allowlist: ReadonlySet<string>,
  liveRecipeIds: ReadonlySet<string>,
): PublishedNotLiveRecipe[] {
  return candidates
    .filter(
      (candidate) =>
        candidate.status === "published" &&
        candidate.recipeId !== undefined &&
        allowlist.has(candidate.recipeId) &&
        !liveRecipeIds.has(candidate.recipeId),
    )
    .map((candidate) => ({
      candidateId: candidate.id,
      title: candidate.sourceTitle ?? candidate.recipeId ?? "Uten tittel",
    }));
}
