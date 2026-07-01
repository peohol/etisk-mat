import { RecipeOverrideAuditEntry } from "@etisk-mat/domain";

/** Rad i `recipe_override_audit`-tabellen (snake_case, ADR 0132 slice 6). */
export interface RecipeOverrideAuditRow {
  id: string;
  recipe_id: string;
  event: string;
  ingredients: unknown;
  previous_ingredients: unknown | null;
  updated_by: string | null;
  recorded_at: string;
}

/**
 * Lagringsuavhengig port for `recipe_override_audit`. APPEND-ONLY: kun `insert` (én ny rad per hendelse)
 * + lesninger. INGEN update/delete – loggen er uforanderlig (ADR 0132/0122).
 */
export interface RecipeOverrideAuditRowStore {
  insert(row: RecipeOverrideAuditRow): Promise<void>;
  selectByRecipe(recipeId: string): Promise<RecipeOverrideAuditRow[]>;
  selectAll(): Promise<RecipeOverrideAuditRow[]>;
}

/** Mapper en validert `RecipeOverrideAuditEntry` til en databaserad. Lister lagres som jsonb. */
export function toRecipeOverrideAuditRow(entry: RecipeOverrideAuditEntry): RecipeOverrideAuditRow {
  return {
    id: entry.id,
    recipe_id: entry.recipeId,
    event: entry.event,
    ingredients: entry.ingredients,
    previous_ingredients: entry.previousIngredients ?? null,
    updated_by: entry.updatedBy ?? null,
    recorded_at: entry.recordedAt,
  };
}

/** Mapper en databaserad tilbake til en validert `RecipeOverrideAuditEntry`. */
export function fromRecipeOverrideAuditRow(row: RecipeOverrideAuditRow): RecipeOverrideAuditEntry {
  return RecipeOverrideAuditEntry.parse({
    id: row.id,
    recipeId: row.recipe_id,
    event: row.event,
    ingredients: row.ingredients,
    ...(row.previous_ingredients !== null && row.previous_ingredients !== undefined
      ? { previousIngredients: row.previous_ingredients }
      : {}),
    ...(row.updated_by !== null ? { updatedBy: row.updated_by } : {}),
    recordedAt: row.recorded_at,
  });
}
