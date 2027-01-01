import { cache } from "react";
import type { EvidenceItem, Ingredient, Recipe } from "@etisk-mat/domain";
import { loadFallbackRecipes } from "@/data/pipeline-corpus";
import {
  loadPipelineReference,
  withRecipeFileData,
  type ReviewableRecipe,
} from "@/data/pipeline-reference";
import { loadLivePublishedRecipes } from "@/lib/supabase/published-recipes-live";

/**
 * Publiserte oppskrifter for web-visningen (ADR 0070/0071/0140/0141/0142/0143).
 *
 * Steg 2 – del D (ADR 0143): det innebakte oppskrifts-bundlet (`published-recipes.generated.json`) er
 * PENSJONERT. Oppskriftene leses nå LIVE fra Supabase per forespørsel (`loadPublishedPipelineData`), med
 * en Node-only filsystem-fallback (`loadFallbackRecipes`, `data/pipeline/`) i dev/CI/tester. Den
 * PROD-TRYGGE, SYNKRONE referansedataen – som leses ved modul-init og ikke kan bli async uten å endre den
 * frosne skåringsstien – bor nå i et lite committet, IKKE-oppskrifts datasett
 * (`pipeline-reference.generated.json`, generert av `scripts/sync-pipeline-reference.mjs`):
 *
 *   - `ingredientDrafts`:    pipeline-kanoniserte ingrediens-utkast (limesaft, kajennepepper, …).
 *   - `adminEvidence`:       admin-innlagte bevis (enter_data, ADR 0113).
 *   - `reviewable`:          needs_review-kandidater admin kan godkjenne i appen (ADR 0082).
 *   - `recipeIngredientIds`: de distinkte ingrediens-id-ene brukt i de publiserte oppskriftene –
 *                            ingrediens-katalogens prod-trygge kilde (uten å dra med oppskriftene).
 *   - `recipeCategories`:    måltid, serveringsrolle og rettstype per oppskrift (#825).
 *   - `recipePortions`:      kildens ord om porsjonene og vurderingen av dem (ADR 20270101-h4x4).
 *   - `recipeStepFlows`:     rekkefølgen i stegene (ADR 20270101-6wx4).
 *
 * Kjør `pnpm --filter @etisk-mat/web sync:reference` og commit den genererte fila når en ny oppskrift/
 * ingrediens publiseres (eller en ny ingrediens tas i bruk). Selve oppskriftene trenger IKKE et eget
 * sync-steg lenger – de leses live.
 */

// Referansedataen bor i en egen modul uten andre avhengigheter, så id-broen kan bruke den uten en sirkel.
export {
  loadPipelineReference,
  type PipelineReference,
  type ReviewableRecipe,
} from "@/data/pipeline-reference";

export interface PublishedPipelineData {
  recipes: Recipe[];
  ingredientDrafts: Ingredient[];
  /** Oppskrifter som venter på admins vurdering; vises kun når det finnes en godkjenning i Supabase. */
  reviewable: ReviewableRecipe[];
  /** Admin-innlagte bevis (enter_data, ADR 0113) – union-es inn i bevis-oppslaget for web-skåringen. */
  adminEvidence: EvidenceItem[];
}

/**
 * Publiserte oppskrifter for lese-stiene (ADR 0141/0143). Leser oppskriftene LIVE fra Supabase per
 * forespørsel og brokeret tilbake til fixture-id (id-broen i `recipe-id-bridge.ts`), så
 * overlegg/substitusjoner/vurderinger fortsatt matcher. `ingredientDrafts`/`reviewable`/`adminEvidence`
 * kommer fra den committede referansedataen. Uten Supabase (lokalt og i CI)
 * brukes den Node-only filsystem-fallbacken (`loadFallbackRecipes`, `data/pipeline/`). Den har med
 * oppskrifter som ikke er gjort synlige, så på nettstedet brukes den aldri: svarer ikke databasen, kastes
 * `CatalogueUnavailableError`, og `app/error.tsx` sier fra (#721).
 *
 * Request-memoisert (`react`-cache): live-lesingen + ombrokeringen skjer maks én gang per forespørsel,
 * og nedstrøms (oppskriftsvisninger) deler samme `recipes`-array.
 */
export const loadPublishedPipelineData = cache(async (): Promise<PublishedPipelineData> => {
  const ref = loadPipelineReference();
  const live = await loadLivePublishedRecipes(ref.ingredientDrafts.map((draft) => draft.id));
  return {
    recipes: live ? withRecipeFileData(live) : loadFallbackRecipes(),
    ingredientDrafts: ref.ingredientDrafts,
    reviewable: ref.reviewable,
    adminEvidence: ref.adminEvidence,
  };
});
