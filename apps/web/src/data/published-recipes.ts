import { cache } from "react";
import { EvidenceItem, Ingredient, Recipe } from "@etisk-mat/domain";
import generated from "./published-recipes.generated.json";
import { loadLivePublishedRecipes } from "@/lib/supabase/published-recipes-live";

/**
 * Publiserte oppskrifter for web-visningen (ADR 0070/0071/0140).
 *
 * Steg 2 – del B (ADR 0141): de PUBLISERTE oppskriftene leses nå LIVE fra Supabase per forespørsel
 * (`loadPublishedPipelineData`, async). Steg 2 – del C (ADR 0142): også de gjenværende admin-flatene
 * som listet/telte oppskrifter (ingrediensregister, admin-oppskriftsliste, admin-dashboard-telling)
 * leser nå live via `publishedRecipes()`/`publishedRecipeViews()`.
 *
 * Det innebakte bundlet (`published-recipes.generated.json`, generert av
 * `scripts/sync-published-recipes.mjs`) har derfor en INNSNEVRET rolle og beholdes BEVISST i v1
 * (ADR 0142) som tre ting: (a) degraderings-fallback for oppskrifts-lese-stiene når Supabase ikke er
 * konfigurert (lokal dev/CI/tester), (b) synkron REFERANSEDATA (ingrediens-utkast + admin-bevis +
 * reviewable) som det uendrede `pipelineRecipeView` + ingredienskatalogen leser ved modul-init – disse
 * kan ikke bli async uten å endre den frosne skåringsstien, og (c) testfixtur. `loadStaticPipelineData()`
 * er den synkrone bundle-leseren for disse rollene. Full sletting (fil + `sync:recipes`) er sporet som
 * Del D i `TODO.md`.
 *
 * Kjør `pnpm --filter @etisk-mat/web sync:recipes` og commit den genererte fila når en ny oppskrift
 * publiseres (til fallback-/referansestien er pensjonert).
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

/**
 * Synkron lesing av det innebakte bundlet (`published-recipes.generated.json`). Dette var tidligere
 * `loadPublishedPipelineData()`; etter ADR 0141/0142 er det fallback-/referansekilden. Brukes av:
 * (a) den synkrone REFERANSEDATAEN (`ingredientDrafts`/`adminEvidence`/`reviewable`) som det uendrede
 * `pipelineRecipeView` + ingredienskatalogen + veiledet matlaging leser ved modul-init, (b) testene, og
 * (c) som degraderings-fallback for `loadPublishedPipelineData()` når Supabase ikke er konfigurert. De
 * brukerrettede + admin-oppskriftslistene leser nå live (`publishedRecipes()`/`publishedRecipeViews()`).
 */
export function loadStaticPipelineData(): PublishedPipelineData {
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

/**
 * Publiserte oppskrifter for de brukerrettede lese-stiene (ADR 0141). Leser oppskriftene LIVE fra
 * Supabase per forespørsel og brokeret tilbake til fixture-id (id-broen i `recipe-id-bridge.ts`), så
 * overlegg/substitusjoner/vurderinger fortsatt matcher. `ingredientDrafts`/`reviewable`/`adminEvidence`
 * beholdes fra det innebakte bundlet (v1). Degraderer til hele det statiske bundlet når Supabase
 * mangler/feiler (live-stien returnerer da null).
 *
 * Request-memoisert (`react`-cache): live-lesingen + ombrokeringen skjer maks én gang per forespørsel,
 * og nedstrøms (oppskriftsvisninger) deler samme `recipes`-array.
 */
export const loadPublishedPipelineData = cache(async (): Promise<PublishedPipelineData> => {
  const staticData = loadStaticPipelineData();
  const live = await loadLivePublishedRecipes(staticData.ingredientDrafts.map((draft) => draft.id));
  return {
    recipes: live ?? staticData.recipes,
    ingredientDrafts: staticData.ingredientDrafts,
    reviewable: staticData.reviewable,
    adminEvidence: staticData.adminEvidence,
  };
});
