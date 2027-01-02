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
import type { RecipeListItem } from "@/lib/recipe-list";
import { publishedRecipes, publishedRecipeViews, type RecipeView } from "@/lib/recipe-data";
import { toRecipeListItem } from "@/lib/search-data";
import { loadRecipeAdminStates } from "@/lib/supabase/recipe-admin-state";
import { loadAllEntityImages, resolveEntityImageUrl } from "@/lib/supabase/entity-image";

export { isRecipeSlugVisible };
export type { RecipeVisibilityIndex };

/** Hva som er skjult, slettet eller tatt ut av bruk, og hva som er erstattet av en ny oppskrift som er synlig. */
async function loadVisibility(): Promise<{ index: RecipeVisibilityIndex; replaced: string[] }> {
  const { withdrawnRecipes, replacedRecipes } = loadPipelineReference();
  const states = await loadRecipeAdminStates();
  const index = buildRecipeVisibilityIndex(states, withdrawnRecipes.values());
  if (replacedRecipes.size === 0) return { index, replaced: [] };
  const replaced = replacedRecipeSlugs(
    (await publishedRecipes()).filter(({ slug }) => isRecipeSlugVisible(slug, index)),
  );
  return {
    index: buildRecipeVisibilityIndex(states, [...withdrawnRecipes.values(), ...replaced]),
    replaced,
  };
}

/** Hva som ikke vises. Uten Supabase gjelder bare det som er tatt ut av bruk eller erstattet. */
export const loadRecipeVisibility = async (): Promise<RecipeVisibilityIndex> =>
  (await loadVisibility()).index;

/** Adressene til det som er erstattet, etter samme regel for agentene som på nettstedet. */
export const loadReplacedRecipeSlugs = async (): Promise<ReadonlySet<string>> =>
  new Set((await loadVisibility()).replaced);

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
