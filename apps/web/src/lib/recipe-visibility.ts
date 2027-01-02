// Synlighetsfilter for oppskrifter (ADR 0085). Oppskriftene som vises i appen kommer fra
// `publishedRecipeViews()` (bundlede pipeline-oppskrifter + oppskrifter admin har godkjent i appen,
// ADR 0082). Admins skjul/slett-overlegg ligger i Supabase; her leses det per forespørsel og brukes
// til å filtrere bort skjulte/slettede oppskrifter i alle offentlige visninger. Uten
// Supabase (lokalt og i CI) er alt synlig. Feiler lesingen, sier siden fra i stedet for å vise noe skjult (#721).

import {
  buildRecipeVisibilityIndex,
  isRecipeSlugVisible,
  type RecipeVisibilityIndex,
} from "@etisk-mat/domain";
import { loadPipelineReference, replacedRecipeSlugs } from "@/data/pipeline-reference";
import { loadPublishedPipelineData } from "@/data/published-recipes";
import type { RecipeListItem } from "@/lib/recipe-list";
import { publishedRecipeViews, type RecipeView } from "@/lib/recipe-data";
import { toRecipeListItem } from "@/lib/search-data";
import { loadRecipeAdminStates } from "@/lib/supabase/recipe-admin-state";
import { loadAllEntityImages, resolveEntityImageUrl } from "@/lib/supabase/entity-image";

export { isRecipeSlugVisible };
export type { RecipeVisibilityIndex };

/** Hva som er skjult, slettet, erstattet eller tatt ut av bruk. Uten Supabase gjelder ikke de to første. */
export async function loadRecipeVisibility(): Promise<RecipeVisibilityIndex> {
  const reference = loadPipelineReference();
  const states = await loadRecipeAdminStates();
  const index = buildRecipeVisibilityIndex(states, reference.withdrawnRecipes.values());
  if (reference.replacedRecipes.size === 0) return index;
  const { recipes } = await loadPublishedPipelineData();
  const visible = recipes.filter(({ slug }) => isRecipeSlugVisible(slug, index));
  return buildRecipeVisibilityIndex(states, [
    ...reference.withdrawnRecipes.values(),
    ...replacedRecipeSlugs(visible),
  ]);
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
    const imageUrl = resolveEntityImageUrl(images, "recipe", view.id);
    return imageUrl ? { ...item, imageUrl } : item;
  });
}
