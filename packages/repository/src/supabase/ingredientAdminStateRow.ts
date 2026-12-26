import { IngredientAdminState } from "@etisk-mat/domain";

/** Rad i `ingredient_admin_state`-tabellen (snake_case). */
export interface IngredientAdminStateRow {
  ingredient_key: string;
  created_at: string;
}

/** Lagringsuavhengig port for `ingredient_admin_state`. */
export interface IngredientAdminStateRowStore {
  /** Upsert på `ingredient_key` (idempotent – å slette en allerede slettet ingrediens er en no-op). */
  upsertByKey(row: IngredientAdminStateRow): Promise<void>;
  /** Fjern overlegget (idempotent). */
  deleteByKey(ingredientKey: string): Promise<void>;
  selectAll(): Promise<IngredientAdminStateRow[]>;
}

/** Mapper en validert IngredientAdminState til en databaserad. */
export function toIngredientAdminStateRow(state: IngredientAdminState): IngredientAdminStateRow {
  return {
    ingredient_key: state.ingredientKey,
    created_at: state.createdAt,
  };
}

/** Mapper en databaserad tilbake til en validert IngredientAdminState. */
export function fromIngredientAdminStateRow(row: IngredientAdminStateRow): IngredientAdminState {
  return IngredientAdminState.parse({
    ingredientKey: row.ingredient_key,
    createdAt: row.created_at,
  });
}
