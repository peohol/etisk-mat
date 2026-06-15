// Synlighetsfilter for oppskrifter (ADR 0082). Oppskriftene som vises i appen leses fra bundlet JSON
// (de statiske `recipeViews`/`recipeListItems`), mens admins skjul/slett-overlegg ligger i Supabase.
// Her leses overlegget per forespørsel og brukes til å filtrere bort skjulte/slettede oppskrifter i
// alle offentlige visninger. Feiler/ukonfigurert → tomt overlegg = alt synlig (fail-open: en
// database-blipp skal ikke ta ned hele oppskriftskatalogen).

import {
  buildRecipeVisibilityIndex,
  isRecipeSlugVisible,
  type RecipeVisibilityIndex,
} from "@etisk-mat/domain";
import type { RecipeListItem } from "@/components/RecipesList";
import { recipeViews, type RecipeView } from "@/lib/recipe-data";
import { recipeListItems } from "@/lib/search-data";
import { loadRecipeAdminStates } from "@/lib/supabase/recipe-admin-state";

export { isRecipeSlugVisible };
export type { RecipeVisibilityIndex };

/** Skjul/slett-overlegget for oppskrifter. Tomt (alt synlig) når Supabase ikke er konfigurert. */
export async function loadRecipeVisibility(): Promise<RecipeVisibilityIndex> {
  return buildRecipeVisibilityIndex(await loadRecipeAdminStates());
}

/** Publiserte oppskrifts-visninger minus skjulte/slettede (per forespørsel). */
export async function loadVisibleRecipeViews(): Promise<RecipeView[]> {
  const index = await loadRecipeVisibility();
  return recipeViews.filter((view) => isRecipeSlugVisible(view.slug, index));
}

/** Oppskrifts-listeelementer minus skjulte/slettede (per forespørsel). */
export async function loadVisibleRecipeListItems(): Promise<RecipeListItem[]> {
  const index = await loadRecipeVisibility();
  return recipeListItems.filter((item) => isRecipeSlugVisible(item.slug, index));
}
