import {
  RecipeAdminState,
  RecipeVisibilityAuditEntry,
  type RecipeVisibilityAction,
} from "@etisk-mat/domain";

/** Rad i `recipe_admin_state`-tabellen (snake_case). */
export interface RecipeAdminStateRow {
  recipe_slug: string;
  state: string;
  reviewed_by: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

/** Rad i `recipe_visibility_audit`-tabellen (snake_case). */
export interface RecipeVisibilityAuditRow {
  id: string;
  recipe_slug: string;
  event: string;
  reviewed_by: string | null;
  note: string | null;
  recorded_at: string;
}

/** Argumentene til databasefunksjonen `set_recipe_visibility`. */
export interface SetRecipeVisibilityArgs {
  p_slug: string;
  p_action: RecipeVisibilityAction;
  p_actor: string | null;
  p_note: string | null;
  /** Skjulingen redaktøren så. Brukes bare når oppskriften skal vises igjen. */
  p_hidden_at: string | null;
}

/**
 * Lagringsuavhengig port for synligheten til oppskriftene. Det finnes bare én vei til å endre den, og den skriver
 * historikken i samme transaksjon (#612).
 */
export interface RecipeAdminStateRowStore {
  change(args: SetRecipeVisibilityArgs): Promise<unknown>;
  selectAll(): Promise<RecipeAdminStateRow[]>;
  /** Endringene for én oppskrift, nyeste først. */
  selectHistory(recipeSlug: string): Promise<RecipeVisibilityAuditRow[]>;
}

/** Mapper en databaserad tilbake til en validert RecipeAdminState. */
export function fromRecipeAdminStateRow(row: RecipeAdminStateRow): RecipeAdminState {
  return RecipeAdminState.parse({
    recipeSlug: row.recipe_slug,
    state: row.state,
    ...(row.reviewed_by !== null ? { reviewedBy: row.reviewed_by } : {}),
    ...(row.note !== null ? { note: row.note } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

/** Mapper en databaserad til en validert linje i historikken. */
export function fromRecipeVisibilityAuditRow(
  row: RecipeVisibilityAuditRow,
): RecipeVisibilityAuditEntry {
  return RecipeVisibilityAuditEntry.parse({
    id: row.id,
    recipeSlug: row.recipe_slug,
    event: row.event,
    ...(row.reviewed_by !== null ? { reviewedBy: row.reviewed_by } : {}),
    ...(row.note !== null ? { note: row.note } : {}),
    recordedAt: row.recorded_at,
  });
}
