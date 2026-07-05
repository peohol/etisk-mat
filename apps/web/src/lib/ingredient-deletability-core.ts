import type { IngredientDataBorrow } from "@etisk-mat/domain";
import { unionIngredientDataBorrows } from "@etisk-mat/domain";
import { INGREDIENT_DATA_BORROWS } from "@etisk-mat/matvaretabellen";
import { recipeUsageByStorageId, resolveIngredientStorageId, type RecipeForUsage } from "@/data/ingredient-registry";

/*
 * Ren, testbar kjerne for «er ingrediensen trygt slettbar?» (ADR 0167). Ingen server-/data-
 * avhengigheter, så den kan enhetstestes; server-siden (`ingredient-admin-data.ts` og selve
 * slett-handlingen) mater den med data lastet fra Supabase/pipelinen.
 */

export interface IngredientDeletability {
  /** Ikke referert av noen LIVE (live-katalog-allowlistet) oppskrift. */
  unused: boolean;
  /** Trygt å slette for godt – se `ingredientDeletability` for hva som kreves utover `unused`. */
  deletable: boolean;
}

/**
 * Er ingrediensen trygt slettbar? `unused` alene er ikke nok – to andre ting kan gjøre en
 * «ikke i bruk»-ingrediens likevel nødvendig:
 *  1. Den er en aktiv datalån-UTLÅNER (`allBorrows`): en annen ingrediens' nærings-/tetthetstall
 *     kommer herfra – forsvinner utlåneren, mister låntakeren kildedataen sin.
 *  2. Den brukes i en oppskrift som ER ferdig kildebelagt i pipelinen (PUBLISERT-status der,
 *     `recipeIngredientIds`) men som ennå ikke er lagt til live-katalog-allowlisten (ADR 0157) – reelt
 *     «i bruk» selv om den ikke teller i `usage` (kun live-allowlistede oppskrifter) ennå.
 */
export function ingredientDeletability(input: {
  ingredientId: string;
  dbBorrows: readonly IngredientDataBorrow[];
  recipes: readonly RecipeForUsage[];
  recipeIngredientIds: readonly string[];
}): IngredientDeletability {
  const usage = recipeUsageByStorageId(input.recipes);
  const storageId = resolveIngredientStorageId(input.ingredientId);
  const unused = (usage.get(storageId) ?? 0) === 0;

  // Bevisst ULIKT id-rom her: datalån (`allBorrows`) og `recipeIngredientIds` er alltid nøklet på
  // fixture-/korpus-id-en (aldri lagrings-uuid-en), så vi sjekker mot `input.ingredientId` direkte –
  // ikke `storageId`. For en katalog-ingrediens ER `input.ingredientId` alt fixture-id-en (siden
  // katalogen aldri remapper `.id`). For en ren live-ingrediens (allerede uuid) kan ingen av delene
  // noensinne matche – en levende ingrediens uten fixture-motpart kan verken være en deklarert
  // utlåner eller stå i `recipeIngredientIds`, så begge sjekkene faller trygt tilbake til `false`.
  const allBorrows = unionIngredientDataBorrows(INGREDIENT_DATA_BORROWS, input.dbBorrows);
  const isActiveLender = allBorrows.some(
    (borrow) =>
      borrow.nutritionFromId === input.ingredientId || borrow.densityFromId === input.ingredientId,
  );
  const isQueuedForPublishedRecipe = input.recipeIngredientIds.includes(input.ingredientId);

  return { unused, deletable: unused && !isActiveLender && !isQueuedForPublishedRecipe };
}
