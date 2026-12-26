// Admin: ingrediensregisteret = ingrediensene i databasen (Supabase `ingredients`). Disse beholdes
// uavhengig av oppskrifter og slettes ALDRI automatisk når en oppskrift fjernes – arbeidet i hver
// ingrediens er verdt å ta vare på (ADR 0085). Men admin skal kunne slette en ingrediens som ikke er
// i bruk i NOEN oppskrift. Denne modulen regner ut hvilke lagrings-id-er (uuid) som er referert av
// de publiserte oppskriftene, slik at en ingrediens trygt kan markeres som «ubrukt» (kan slettes).
//
// Oppskriftslinjer bruker fil-id-er, mens databaseradene har uuid-er; `resolveIngredientStorageId` er den
// ene oversettelsen (#608). Databasen har dessuten en hard fremmednøkkel fra `recipe_ingredients` til
// `ingredients` (uten cascade) – denne sjekken er en tidlig, forklarbar guard på toppen av det.

import { resolveIngredientStorageId } from "@/data/ingredient-id-bridge";

/** En minimal oppskrift for bruksopptelling (kun ingrediens-referansene teller). */
export interface RecipeForUsage {
  ingredients: readonly { ingredientId: string }[];
}

/**
 * Antall oppskrifter som bruker hver lagrings-id (uuid). Hver oppskrift telles én gang per ingrediens
 * (en oppskrift som nevner samme ingrediens på to linjer teller som 1). Ren funksjon –
 * `resolveStorageId` injiseres for testbarhet.
 */
export function recipeUsageByStorageId(
  recipes: readonly RecipeForUsage[],
  resolveStorageId: (fixtureId: string) => string = resolveIngredientStorageId,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const recipe of recipes) {
    const seen = new Set<string>();
    for (const line of recipe.ingredients) {
      const id = resolveStorageId(line.ingredientId);
      if (seen.has(id)) continue;
      seen.add(id);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return counts;
}

/** Er ingrediensen (lagrings-id) i bruk i minst én av oppskriftene? */
export function isIngredientUsed(
  storageId: string,
  recipes: readonly RecipeForUsage[],
  resolveStorageId: (fixtureId: string) => string = resolveIngredientStorageId,
): boolean {
  for (const recipe of recipes) {
    for (const line of recipe.ingredients) {
      if (resolveStorageId(line.ingredientId) === storageId) return true;
    }
  }
  return false;
}
