// Synlighetsfilter for oppskrifter (ADR 0085). Oppskriftene som vises i appen kommer fra
// `publishedRecipeViews()` (bundlede pipeline-oppskrifter + oppskrifter admin har godkjent i appen,
// ADR 0082). Admins skjul/slett-overlegg ligger i Supabase; her leses det per forespørsel og brukes
// til å filtrere bort skjulte/slettede oppskrifter i alle offentlige visninger. Feiler/ukonfigurert
// → tomt overlegg = alt synlig (fail-open: en database-blipp skal ikke ta ned oppskriftskatalogen).

import {
  buildRecipeVisibilityIndex,
  isRecipeSlugVisible,
  type RecipeVisibilityIndex,
} from "@etisk-mat/domain";
import type { RecipeListItem } from "@/components/RecipesList";
import { publishedRecipeViews, type RecipeView } from "@/lib/recipe-data";
import { toRecipeListItem } from "@/lib/search-data";
import { loadRecipeAdminStates } from "@/lib/supabase/recipe-admin-state";
import { entityImagePublicUrl, loadAllEntityImages } from "@/lib/supabase/entity-image";

export { isRecipeSlugVisible };
export type { RecipeVisibilityIndex };

/** Skjul/slett-overlegget for oppskrifter. Tomt (alt synlig) når Supabase ikke er konfigurert. */
export async function loadRecipeVisibility(): Promise<RecipeVisibilityIndex> {
  return buildRecipeVisibilityIndex(await loadRecipeAdminStates());
}

/** Synlige oppskrifts-visninger: publiserte (inkl. godkjente) minus skjulte/slettede. */
export async function loadVisibleRecipeViews(): Promise<RecipeView[]> {
  const [views, index] = await Promise.all([publishedRecipeViews(), loadRecipeVisibility()]);
  return views.filter((view) => isRecipeSlugVisible(view.slug, index));
}

/** Synlige oppskrifts-listeelementer (for liste/søk), med ev. miniatyrbilde (ADR 0150). */
export async function loadVisibleRecipeListItems(): Promise<RecipeListItem[]> {
  const [views, images] = await Promise.all([loadVisibleRecipeViews(), loadAllEntityImages()]);
  return views.map((view) => {
    const item = toRecipeListItem(view);
    const image = images.get(`recipe:${view.id}`);
    const imageUrl = image ? entityImagePublicUrl(image.storagePath) : null;
    return imageUrl ? { ...item, imageUrl } : item;
  });
}
