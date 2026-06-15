import { RecipeAdminState } from "@etisk-mat/domain";

/** Rad i `recipe_admin_state`-tabellen (snake_case). */
export interface RecipeAdminStateRow {
  recipe_slug: string;
  state: string;
  reviewed_by: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

/** Lagringsuavhengig port for `recipe_admin_state`. */
export interface RecipeAdminStateRowStore {
  /** Upsert på `recipe_slug`: en ny tilstand ERSTATTER den forrige for samme oppskrift. */
  upsertBySlug(row: RecipeAdminStateRow): Promise<void>;
  selectBySlug(recipeSlug: string): Promise<RecipeAdminStateRow | null>;
  selectAll(): Promise<RecipeAdminStateRow[]>;
  deleteBySlug(recipeSlug: string): Promise<boolean>;
}

/** Mapper en validert RecipeAdminState til en databaserad. */
export function toRecipeAdminStateRow(state: RecipeAdminState): RecipeAdminStateRow {
  return {
    recipe_slug: state.recipeSlug,
    state: state.state,
    reviewed_by: state.reviewedBy ?? null,
    note: state.note ?? null,
    created_at: state.createdAt,
    updated_at: state.updatedAt,
  };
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
