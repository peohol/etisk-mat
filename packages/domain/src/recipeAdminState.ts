import { z } from "zod";
import { IsoDateTime } from "./common";

/**
 * Admin-overlegg for å skjule eller slette en oppskrift (ADR 0085).
 *
 * Oppskriftene som vises i appen leses fra bundlet JSON (ADR 0070/0071), ikke fra en levende
 * oppskriftstabell, så «skjul/slett» kan ikke redigere en oppskriftsrad. I stedet lagres én
 * overleggspost per oppskrift som filtreres bort ved visning:
 *  - `hidden`: skjult, men reversibelt – kan gjenopprettes (overleggsposten fjernes).
 *  - `deleted`: permanent fjernet – kan ikke gjenopprettes fra flaten.
 *
 * Posten nøkles på oppskriftens `slug` (det URL-er og visninger bruker), som en tekst-referanse
 * uten hard fremmednøkkel – oppskriftene er ikke Supabase-rader (jf. ADR 0081).
 */
export const RecipeVisibilityState = z.enum(["hidden", "deleted"]);
export type RecipeVisibilityState = z.infer<typeof RecipeVisibilityState>;

export const RecipeAdminState = z.object({
  /** Oppskriftens slug (referanse til den bundlede oppskriften, ikke FK). Én post per oppskrift. */
  recipeSlug: z.string().min(1),
  state: RecipeVisibilityState,
  /** Hvem som tok handlingen (admin-identitet; valgfri mens admin er uautentisert). */
  reviewedBy: z.string().min(1).optional(),
  note: z.string().min(1).optional(),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type RecipeAdminState = z.infer<typeof RecipeAdminState>;

/** Skjulte og slettede slugs utledet fra overleggene – brukt til å filtrere offentlige visninger. */
export interface RecipeVisibilityIndex {
  hidden: ReadonlySet<string>;
  deleted: ReadonlySet<string>;
}

/** Bygger et oppslag (skjult/slettet) fra overleggene. Ren funksjon. */
export function buildRecipeVisibilityIndex(
  states: readonly RecipeAdminState[],
): RecipeVisibilityIndex {
  const hidden = new Set<string>();
  const deleted = new Set<string>();
  for (const state of states) {
    if (state.state === "deleted") deleted.add(state.recipeSlug);
    else hidden.add(state.recipeSlug);
  }
  return { hidden, deleted };
}

/** Skal en oppskrift (på slug) vises offentlig? Den må verken være skjult eller slettet. */
export function isRecipeSlugVisible(slug: string, index: RecipeVisibilityIndex): boolean {
  return !index.hidden.has(slug) && !index.deleted.has(slug);
}
