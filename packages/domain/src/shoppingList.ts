import { z } from "zod";
import { Id, IsoDateTime } from "./common";

/**
 * «Min handleliste» (ADR 0086) – det innloggede brukerlaget for å planlegge retter og samle det man
 * må handle. Bevisst minimal lagring: vi lagrer KUN hvilke retter brukeren har planlagt (+ hvilke
 * ingredienser hen manglet da retten ble lagt til) og hvilke ingredienser hen har huket av som
 * handlet. Selve mengdene og prisene på handlelista UTLEDES i app-laget fra rettenes oppskriftsdata.
 *
 * Hvorfor utlede i stedet for å lagre summen? Fordi flere planlagte retter kan dele ingredienser.
 * Når lista bygges på nytt fra de gjenværende rettene hver gang, trekkes nøyaktig den slettede
 * rettens bidrag fra automatisk, mens overlappende mengder fra andre retter blir igjen – uten at vi
 * trenger å bokføre fraksjoner manuelt.
 */

// Romslige øvre grenser (defense-in-depth) så én rad ikke kan vokse ubegrenset; langt over reelle
// behov. Server-handlingene saner uansett id-ene mot appens egne data før lagring.
const MAX_PLANNED_RECIPES = 200;
const MAX_INGREDIENT_IDS = 1000;

/** Én planlagt rett i en brukers handleliste. */
export const PlannedRecipe = z.object({
  /** Oppskriftens visnings-id (f.eks. "recipe-rod-linsegryte"). */
  recipeId: Id,
  /**
   * Ingrediens-id-ene brukeren manglet (ikke hadde i kurven) da retten ble planlagt – det som
   * havner på handlelista. Fryses ved planlegging, så lista er forutsigbar selv om kurven endres.
   */
  missingIngredientIds: z.array(Id).max(MAX_INGREDIENT_IDS).default([]),
  addedAt: IsoDateTime,
});
export type PlannedRecipe = z.infer<typeof PlannedRecipe>;

/**
 * En brukers handleliste: de planlagte rettene + hvilke ingredienser brukeren har krysset av som
 * handlet (vedvarer på tvers av økter og enheter). Én rad per bruker i persistenslaget.
 */
export const ShoppingList = z.object({
  userId: Id,
  plannedRecipes: z.array(PlannedRecipe).max(MAX_PLANNED_RECIPES).default([]),
  /** Ingrediens-id-er brukeren har huket av som handlet i butikken. */
  checkedIngredientIds: z.array(Id).max(MAX_INGREDIENT_IDS).default([]),
  updatedAt: IsoDateTime,
});
export type ShoppingList = z.infer<typeof ShoppingList>;

/** Tom handleliste for en bruker (ingen planlagte retter, ingenting avkrysset). */
export function defaultShoppingList(userId: string, updatedAt: string): ShoppingList {
  return ShoppingList.parse({ userId, updatedAt });
}
