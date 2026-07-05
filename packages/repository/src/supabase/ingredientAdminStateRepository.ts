import { IngredientAdminState } from "@etisk-mat/domain";
import { validate } from "@etisk-mat/validation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryValidationError } from "../errors";
import {
  fromIngredientAdminStateRow,
  toIngredientAdminStateRow,
  type IngredientAdminStateRowStore,
} from "./ingredientAdminStateRow";
import { createSupabaseIngredientAdminStateStore } from "./ingredientAdminStateStore";

/**
 * Repository for admins slett-overlegg for katalog-/korpus-ingredienser, backet av
 * `ingredient_admin_state` (ADR 0167). Speiler `SupabaseRecipeAdminStateRepository` (ADR 0085): en
 * katalog-ingrediens er ikke (nødvendigvis) en levende databaserad admin kan fjerne alene, så
 * sletting lagres som ett lite overlegg per ingrediens i stedet for en radsletting.
 */
export class SupabaseIngredientAdminStateRepository {
  private readonly store: IngredientAdminStateRowStore;
  private readonly name = "IngredientAdminState";

  constructor(store: IngredientAdminStateRowStore) {
    this.store = store;
  }

  static fromSupabaseClient(client: SupabaseClient): SupabaseIngredientAdminStateRepository {
    return new SupabaseIngredientAdminStateRepository(
      createSupabaseIngredientAdminStateStore(client),
    );
  }

  private validateInput(input: unknown): IngredientAdminState {
    const result = validate(IngredientAdminState, input);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    return result.data;
  }

  /** Merk én katalog-ingrediens som slettet (idempotent – upsert på `ingredientKey`). */
  async markDeleted(input: unknown): Promise<IngredientAdminState> {
    const state = this.validateInput(input);
    await this.store.upsertByKey(toIngredientAdminStateRow(state));
    return state;
  }

  /** Alle slettede katalog-ingredienser. */
  async list(): Promise<IngredientAdminState[]> {
    const rows = await this.store.selectAll();
    return rows.map((row) => fromIngredientAdminStateRow(row));
  }
}
