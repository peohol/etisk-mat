import {
  isRecipeSlugVisible,
  type CatalogReadiness,
  type RecipeVisibilityIndex,
} from "@etisk-mat/domain";
import { loadCatalogReadiness, type CatalogReadinessLookup } from "@etisk-mat/repository";
import { findPipelineDir, type PipelineCandidateView } from "./pipeline-admin";
import { publishedRecipes } from "@/lib/recipe-data";
import { loadRecipeVisibility } from "@/lib/recipe-visibility";

/**
 * «Synlighet i katalogen» for admin (ADR 0172). En oppskrift kan være `published` i pipeline-køen
 * (committet) UTEN å være synlig i den live katalogen: katalogen leses live fra Supabase, og databasen
 * seedes i dag kun av en manuell workflow. Disse hjelperne finner den mellomtilstanden, så admin kan
 * gjøre oppskriften synlig med ett klikk.
 *
 * «Live» = FAKTISK i Supabase (finnes blant `publishedRecipes()`), ikke bare `published` i fila.
 * En oppskrift redaktøren har skjult eller slettet (ADR 0085), ligger fortsatt der, men vises ikke. Den tilbys derfor
 * verken som klar eller som ny versjon før den vises igjen (#612).
 */

/** Det som ligger i katalogen nå, og hva av det redaktøren har skjult eller slettet. */
export interface LiveCatalog {
  /** Når hver oppskrift sist ble endret. */
  versions: ReadonlyMap<string, string>;
  visibility: RecipeVisibilityIndex;
}

export interface CatalogVisibility {
  /** Er oppskriften klar for katalogen, eller hva venter den på (ADR 0157, #775)? */
  status: CatalogReadiness["status"];
  /** Underoppskriftene som må bli klare først. */
  waitingFor: string[];
  /** Underoppskriftene som blir synlige sammen med den. */
  includes: string[];
  /** Ligger oppskriften i den live katalogen (Supabase) nå? Se også `withdrawn`. */
  isLive: boolean;
  /** Har redaktøren skjult (når) eller slettet den? Da ser ingen den, uansett hva som ellers gjelder. */
  withdrawn?: { state: "hidden"; hiddenAt: string } | { state: "deleted" };
  /** Er den synlig i en eldre versjon enn den som er ferdig nå? */
  hasNewVersion: boolean;
}

/** Er versjonen i køen nyere enn den som vises på nettstedet? */
const isNewer = (ready: string | undefined, live: string | undefined): boolean =>
  ready !== undefined && live !== undefined && Date.parse(ready) > Date.parse(live);

/** Leser bare oppskriftene og hva som er skjult; skårene regnes ikke ut. */
export async function loadLiveCatalog(): Promise<LiveCatalog> {
  const [recipes, visibility] = await Promise.all([publishedRecipes(), loadRecipeVisibility()]);
  return { versions: new Map(recipes.map(({ id, updatedAt }) => [id, updatedAt])), visibility };
}

const isWithdrawn = (slug: string | undefined, { visibility }: LiveCatalog): boolean =>
  slug !== undefined && !isRecipeSlugVisible(slug, visibility);

/** Slår opp synligheten for ÉN oppskrift (fixture-id). Degraderer trygt uten Supabase/allowlist. */
export async function loadCatalogVisibility(recipeFixtureId: string): Promise<CatalogVisibility> {
  const { readinessOf, titleOf, slugOf, updatedAtOf } = loadCatalogReadiness(findPipelineDir());
  const readiness = readinessOf(recipeFixtureId);
  const live = await loadLiveCatalog();
  const slug = slugOf(recipeFixtureId) ?? "";
  const hiddenAt = live.visibility.hidden.get(slug);
  return {
    status: readiness.status,
    waitingFor: subRecipesBlocking(readiness).map(titleOf),
    includes:
      readiness.status === "ready"
        ? readiness.recipeIds
            .filter((id) => id !== recipeFixtureId && !live.versions.has(id))
            .filter((id) => !isWithdrawn(slugOf(id), live))
            .map(titleOf)
        : [],
    isLive: live.versions.has(recipeFixtureId),
    hasNewVersion: isNewer(updatedAtOf(recipeFixtureId), live.versions.get(recipeFixtureId)),
    ...(live.visibility.deleted.has(slug)
      ? { withdrawn: { state: "deleted" as const } }
      : hiddenAt !== undefined
        ? { withdrawn: { state: "hidden" as const, hiddenAt } }
        : {}),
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
 * IKKE live i DB ennå, og som redaktøren ikke har skjult eller slettet. Dette er oppskriftene «gjør synlig»-knappen finnes for, når `waitingFor` er tom.
 */
export function selectPublishedNotLive(
  candidates: readonly PipelineCandidateView[],
  { readinessOf, titleOf, slugOf }: CatalogReadinessLookup,
  live: LiveCatalog,
): PublishedNotLiveRecipe[] {
  return candidates.flatMap(({ id, status, recipeId }) => {
    if (status !== "published" || recipeId === undefined || live.versions.has(recipeId)) return [];
    if (isWithdrawn(slugOf(recipeId), live)) return [];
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
  { readinessOf, titleOf, slugOf, updatedAtOf }: CatalogReadinessLookup,
  live: LiveCatalog,
): NewVersionOfLiveRecipe[] {
  const isUpdateOnly = (recipeId: string) => {
    const readiness = readinessOf(recipeId);
    return readiness.status === "ready" && readiness.recipeIds.every((id) => live.versions.has(id));
  };
  const newVersions = candidates.flatMap(({ id, status, recipeId }) =>
    status === "published" &&
    recipeId !== undefined &&
    isNewer(updatedAtOf(recipeId), live.versions.get(recipeId)) &&
    !isWithdrawn(slugOf(recipeId), live) &&
    isUpdateOnly(recipeId)
      ? [{ candidateId: id, recipeId, title: titleOf(recipeId) }]
      : [],
  );
  return newVersions.sort((a, b) => a.title.localeCompare(b.title, "nb"));
}
