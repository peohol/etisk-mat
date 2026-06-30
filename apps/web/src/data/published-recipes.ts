import { cache } from "react";
import { EvidenceItem, Ingredient, Recipe } from "@etisk-mat/domain";
import reference from "./pipeline-reference.generated.json";
import { loadFallbackRecipes } from "@/data/pipeline-corpus";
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
 *
 * Kjør `pnpm --filter @etisk-mat/web sync:reference` og commit den genererte fila når en ny oppskrift/
 * ingrediens publiseres (eller en ny ingrediens tas i bruk). Selve oppskriftene trenger IKKE et eget
 * sync-steg lenger – de leses live.
 */

/** En needs_review-oppskrift som admin kan godkjenne for publisering i appen (ADR 0082). */
export interface ReviewableRecipe {
  candidateId: string;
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
}

export interface PublishedPipelineData {
  recipes: Recipe[];
  ingredientDrafts: Ingredient[];
  /** Oppskrifter som venter på admins vurdering; vises kun når det finnes en godkjenning i Supabase. */
  reviewable: ReviewableRecipe[];
  /** Admin-innlagte bevis (enter_data, ADR 0113) – union-es inn i bevis-oppslaget for web-skåringen. */
  adminEvidence: EvidenceItem[];
}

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
    const entry = raw as { candidateId?: unknown; recipe?: unknown };
    if (typeof entry.candidateId !== "string") return [];
    const parsed = Recipe.safeParse(entry.recipe);
    return parsed.success ? [{ candidateId: entry.candidateId, recipe: parsed.data }] : [];
  });
  const recipeIngredientIds = (source.recipeIngredientIds ?? []).flatMap((raw) =>
    typeof raw === "string" ? [raw] : [],
  );
  cachedReference = { ingredientDrafts, adminEvidence, reviewable, recipeIngredientIds };
  return cachedReference;
}

/**
 * Publiserte oppskrifter for lese-stiene (ADR 0141/0143). Leser oppskriftene LIVE fra Supabase per
 * forespørsel og brokeret tilbake til fixture-id (id-broen i `recipe-id-bridge.ts`), så
 * overlegg/substitusjoner/vurderinger fortsatt matcher. `ingredientDrafts`/`reviewable`/`adminEvidence`
 * kommer fra den committede referansedataen. Degraderer til den Node-only filsystem-fallbacken
 * (`loadFallbackRecipes`, `data/pipeline/`) når Supabase mangler/feiler. `data/pipeline/` tracer inn i
 * serverless-bunten (ADR 0059, `next.config.mjs`), så fallbacken serverer build-tids-snapshotet også i
 * prod – men aldri ved modul-init (kalles kun her, ved forespørselstid).
 *
 * Request-memoisert (`react`-cache): live-lesingen + ombrokeringen skjer maks én gang per forespørsel,
 * og nedstrøms (oppskriftsvisninger) deler samme `recipes`-array.
 */
export const loadPublishedPipelineData = cache(async (): Promise<PublishedPipelineData> => {
  const ref = loadPipelineReference();
  const live = await loadLivePublishedRecipes(ref.ingredientDrafts.map((draft) => draft.id));
  return {
    recipes: live ?? loadFallbackRecipes(),
    ingredientDrafts: ref.ingredientDrafts,
    reviewable: ref.reviewable,
    adminEvidence: ref.adminEvidence,
  };
});
