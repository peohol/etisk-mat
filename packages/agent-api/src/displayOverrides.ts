import {
  applyIngredientDisplayOverride,
  canonicalizeIngredientRows,
  type Ingredient,
  type IngredientDisplayOverride,
  type IngredientIdentity,
} from "@etisk-mat/domain";

/**
 * Legger redaktørens overlegg (navn og kategori, ADR 0152) oppå ingrediensene agent-API-et leser fra
 * databasen, så agentene ser samme kategori som nettsiden, hullene og skåringen (#608).
 */
export function applyDisplayOverrides(
  ingredients: readonly Ingredient[],
  overrides: readonly IngredientDisplayOverride[],
  identity: IngredientIdentity,
): Ingredient[] {
  const byDatabaseId = new Map(
    canonicalizeIngredientRows(overrides, identity).map((override) => [
      identity.databaseId(override.ingredientId),
      override,
    ]),
  );
  return ingredients.map((ingredient) =>
    applyIngredientDisplayOverride(ingredient, byDatabaseId.get(ingredient.id)),
  );
}
