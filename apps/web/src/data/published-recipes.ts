import { cache } from "react";
import { EvidenceItem, Ingredient, Recipe } from "@etisk-mat/domain";
import generated from "./published-recipes.generated.json";
import { loadLivePublishedRecipes } from "@/lib/supabase/published-recipes-live";

/**
 * Publiserte oppskrifter for web-visningen (ADR 0070/0071/0140).
 *
 * Steg 2 – del B (ADR 0141): de PUBLISERTE oppskriftene leses nå LIVE fra Supabase per forespørsel
 * (`loadPublishedPipelineData`, async). Det innebakte bundlet (`published-recipes.generated.json`,
 * generert av `scripts/sync-published-recipes.mjs`) beholdes som FALLBACK når Supabase ikke er
 * konfigurert (lokal dev/CI/tester), og som kilde for ingrediens-utkast / reviewable / admin-bevis
 * inntil også de flyttes. `loadStaticPipelineData()` er den synkrone bundle-leseren som
 * sekundærflatene (admin/ingrediens) + testene fortsatt bruker.
 *
 * Kjør `pnpm --filter @etisk-mat/web sync:recipes` og commit den genererte fila når en ny oppskrift
 * publiseres (til fallback-stien er pensjonert).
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
 * `loadPublishedPipelineData()`; etter ADR 0141 er det fallback-/sekundærkilden. Brukes av admin-/
 * ingrediensflatene + testene, og som fallback når Supabase ikke er konfigurert.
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
