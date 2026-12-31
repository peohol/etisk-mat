import type { CatalogReadiness } from "@etisk-mat/domain";
import { loadCatalogReadiness, type CatalogReadinessLookup } from "@etisk-mat/repository";
import { findPipelineDir, type PipelineCandidateView } from "./pipeline-admin";
import { publishedRecipes } from "@/lib/recipe-data";

/**
 * «Synlighet i katalogen» for admin (ADR 0172). En oppskrift kan være `published` i pipeline-køen
 * (committet) UTEN å være synlig i den live katalogen: katalogen leses live fra Supabase, og databasen
 * seedes i dag kun av en manuell workflow. Disse hjelperne finner den mellomtilstanden, så admin kan
 * gjøre oppskriften synlig med ett klikk.
 *
 * «Live» = FAKTISK i Supabase (finnes blant `publishedRecipes()`), ikke bare `published` i fila.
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
  /** Er den synlig i en eldre versjon enn den som er ferdig nå? */
  hasNewVersion: boolean;
}

/** Er versjonen i køen nyere enn den som vises på nettstedet? */
const isNewer = (ready: string | undefined, live: string | undefined): boolean =>
  ready !== undefined && live !== undefined && Date.parse(ready) > Date.parse(live);

/** Når oppskriftene som vises på nettstedet nå, sist ble endret. Leser bare oppskriftene; skårene regnes ikke ut. */
export const liveVersions = async (): Promise<ReadonlyMap<string, string>> =>
  new Map((await publishedRecipes()).map(({ id, updatedAt }) => [id, updatedAt]));

/** Slår opp synligheten for ÉN oppskrift (fixture-id). Degraderer trygt uten Supabase/allowlist. */
export async function loadCatalogVisibility(recipeFixtureId: string): Promise<CatalogVisibility> {
  const { readinessOf, titleOf, updatedAtOf } = loadCatalogReadiness(findPipelineDir());
  const readiness = readinessOf(recipeFixtureId);
  const live = await liveVersions();
  return {
    status: readiness.status,
    waitingFor: subRecipesBlocking(readiness).map(titleOf),
    includes:
      readiness.status === "ready"
        ? readiness.recipeIds.filter((id) => id !== recipeFixtureId && !live.has(id)).map(titleOf)
        : [],
    isLive: live.has(recipeFixtureId),
    hasNewVersion: isNewer(updatedAtOf(recipeFixtureId), live.get(recipeFixtureId)),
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

export interface NewVersionOfLiveRecipe {
  candidateId: string;
  recipeId: string;
  title: string;
}

/**
 * Oppskrifter som er synlige, men i en eldre versjon enn den som er ferdig i køen. En kjøring endrer aldri versjonen på
 * nettstedet, så den nye vises først når redaktøren sier fra (ADR 0172). Underoppskriftene følger med når en oppskrift
 * vises, så en rett med en underoppskrift som ikke er synlig, må gjøres synlig for seg. Ren.
 */
export function selectNewVersions(
  candidates: readonly PipelineCandidateView[],
  { readinessOf, titleOf, updatedAtOf }: CatalogReadinessLookup,
  live: ReadonlyMap<string, string>,
): NewVersionOfLiveRecipe[] {
  const isUpdateOnly = (recipeId: string) => {
    const readiness = readinessOf(recipeId);
    return readiness.status === "ready" && readiness.recipeIds.every((id) => live.has(id));
  };
  const newVersions = candidates.flatMap(({ id, status, recipeId }) =>
    status === "published" &&
    recipeId !== undefined &&
    isNewer(updatedAtOf(recipeId), live.get(recipeId)) &&
    isUpdateOnly(recipeId)
      ? [{ candidateId: id, recipeId, title: titleOf(recipeId) }]
      : [],
  );
  return newVersions.sort((a, b) => a.title.localeCompare(b.title, "nb"));
}
