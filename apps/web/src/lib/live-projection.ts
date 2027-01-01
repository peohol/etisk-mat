import "server-only";
import {
  buildPublishedCorpusRepositoriesFromClient,
  createFixtureIdToUuidMapper,
  evaluateLiveProjectionGuard,
  loadCatalogReadiness,
  loadLiveCatalogAllowlist,
  loadPipelineCorpus,
  projectPublishedRecipe,
} from "@etisk-mat/repository";
import { findPipelineDir } from "@/data/pipeline-admin";
import { isRecipeSlugVisible, loadRecipeVisibility } from "@/lib/recipe-visibility";
import { revalidateRecipe } from "@/lib/recipe-visibility-change";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/** Det som kan skje når en ferdig oppskrift skal vises på nettstedet. Teksten til redaktøren velges av siden. */
export type LiveProjectionStatus =
  | "live_ok"
  | "live_error"
  | "live_disabled"
  | "live_nostore"
  | "live_not_allowlisted"
  | "live_waiting_sub_recipe"
  | "live_not_published"
  | "live_withdrawn"
  | "live_blocked_data";

export type LiveProjector = (recipe: { id: string }) => Promise<LiveProjectionStatus>;

/**
 * Skriver ferdige oppskrifter til katalogen på nettstedet (ADR 0172), én om gangen og uten å røre andre. Gir statusen i
 * stedet når skriving ikke er tillatt eller databasen mangler. En oppskrift redaktøren har skjult eller slettet, skrives
 * ikke: den ville fortsatt vært usynlig, og må vises igjen først (#612). Kalleren har kontrollert tilgangen og datahullene.
 */
export function openLiveProjector(): LiveProjector | "live_disabled" | "live_nostore" {
  const guard = evaluateLiveProjectionGuard({
    SUPABASE_URL: process.env.SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    ALLOW_LIVE_PROJECTION: process.env.ALLOW_LIVE_PROJECTION,
    DISABLE_LIVE_PROJECTION: process.env.DISABLE_LIVE_PROJECTION,
  });
  if (guard.mode !== "write") {
    // Logg HVORFOR det ble blokkert (host + generiske grunner, aldri nøkkelen) for diagnostikk.
    console.warn(
      `[live-projection] blokkert (mål: ${guard.targetHost ?? "ukjent"}): ${guard.reasons.join("; ")}`,
    );
    return "live_disabled";
  }
  const client = createSupabaseAdminClient();
  if (!client) return "live_nostore";

  const pipelineDir = findPipelineDir();
  const repositories = buildPublishedCorpusRepositoriesFromClient(client);
  const { slugOf } = loadCatalogReadiness(pipelineDir);
  const source = {
    mapId: createFixtureIdToUuidMapper(),
    raw: loadPipelineCorpus(pipelineDir),
    allowlist: loadLiveCatalogAllowlist(pipelineDir),
  };
  return async ({ id }) => {
    const slug = slugOf(id);
    try {
      if (slug !== undefined && !isRecipeSlugVisible(slug, await loadRecipeVisibility())) {
        return "live_withdrawn";
      }
      const result = await projectPublishedRecipe(repositories, { ...source, recipeId: id });
      if (result.status === "not_allowlisted") return "live_not_allowlisted";
      if (result.status === "waiting_for_sub_recipe") return "live_waiting_sub_recipe";
      if (result.status !== "ready") return "live_not_published";
      if (!result.wrote) {
        // En feil i dataene, ikke en forbigående feil: å prøve igjen hjelper ikke.
        console.warn(`[live-projection] datafeil i "${id}": ${result.errors.join("; ")}`);
        return "live_blocked_data";
      }
    } catch (error) {
      console.error(`[live-projection] uventet feil for "${id}":`, error);
      return "live_error";
    }
    // Tøm bufrene så oppskriften slår igjennom med en gang.
    if (slug !== undefined) revalidateRecipe(slug);
    return "live_ok";
  };
}
