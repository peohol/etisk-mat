import { resolveIngredientStorageId } from "@/data/ingredient-id-bridge";
import { recipeUsageByStorageId, type RecipeForUsage } from "@/data/ingredient-registry";

/*
 * Ren, testbar kjerne for «er ingrediensen trygt slettbar?» (ADR 0167, endret av ADR 0174). Ingen
 * server-/data-avhengigheter, så den kan enhetstestes; server-siden (`ingredient-admin-data.ts` og
 * selve slett-handlingen) mater den med data lastet fra Supabase/pipelinen.
 */

export interface IngredientDeletability {
  /** Ikke referert av noen LIVE (live-katalog-allowlistet) oppskrift. */
  unused: boolean;
  /** Trygt å slette – se `ingredientDeletability` for hva som kreves utover `unused`. */
  deletable: boolean;
}

/**
 * Er ingrediensen trygt slettbar? `unused` alene er ikke nok – den kan likevel trengs fordi den brukes
 * i en oppskrift som ER ferdig kildebelagt i pipelinen (PUBLISERT-status der, `recipeIngredientIds`)
 * men som ennå ikke er lagt til live-katalog-allowlisten (ADR 0157) – reelt «i bruk» selv om den ikke
 * teller i `usage` (kun live-allowlistede oppskrifter) ennå.
 *
 * Å være datalån-UTLÅNER blokkerer IKKE lenger (ADR 0174, endret fra ADR 0167): sletter man en
 * ingrediens andre låner fra, kaskaderes lånet til et HULL hos låntakerne (`dropBorrowsFromDeletedLenders`)
 * i stedet for å hindre slettingen. `recipeIngredientIds` er alltid nøklet på fixture-/korpus-id-en, så
 * vi sjekker mot `input.ingredientId` direkte (ikke `storageId`); en ren live-ingrediens (uuid uten
 * fixture-motpart) matcher aldri og faller trygt tilbake til `false`.
 */
export function ingredientDeletability(input: {
  ingredientId: string;
  recipes: readonly RecipeForUsage[];
  recipeIngredientIds: readonly string[];
}): IngredientDeletability {
  const usage = recipeUsageByStorageId(input.recipes);
  const storageId = resolveIngredientStorageId(input.ingredientId);
  const unused = (usage.get(storageId) ?? 0) === 0;

  const isQueuedForPublishedRecipe = input.recipeIngredientIds.includes(input.ingredientId);

  return { unused, deletable: unused && !isQueuedForPublishedRecipe };
}
