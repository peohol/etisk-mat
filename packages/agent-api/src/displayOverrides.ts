import {
  applyIngredientDisplayOverride,
  type Ingredient,
  type IngredientDisplayOverride,
} from "@etisk-mat/domain";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";

const toStorageId = createFixtureIdToUuidMapper();

/**
 * Legger redaktørens visningsoverlegg (navn og kategori, ADR 0152) oppå ingrediensene agent-API-et leser,
 * så agentene ser samme kategori som nettsiden og hull-oversikten. Et overlegg kan være lagret på
 * fil-id-en (`ing-vaniljeekstrakt`) mens databasen har UUID-en importen ga ingrediensen, så begge
 * nøklene slås opp. Uten dette traff regler avgrenset med kategori ulikt i hull-listen og i
 * oppgavens regler (vaniljeekstrakt: «krydder og urter» i databasen, «smakstilsetninger» i overlegget).
 */
export function applyDisplayOverrides(
  ingredients: readonly Ingredient[],
  overrides: readonly IngredientDisplayOverride[],
): Ingredient[] {
  if (overrides.length === 0) return [...ingredients];
  const byKey = new Map<string, IngredientDisplayOverride>();
  for (const override of overrides) {
    byKey.set(override.ingredientId, override);
    byKey.set(toStorageId(override.ingredientId), override);
  }
  return ingredients.map((ingredient) =>
    applyIngredientDisplayOverride(ingredient, byKey.get(ingredient.id)),
  );
}
