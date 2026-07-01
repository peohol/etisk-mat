import { IngredientGapHint, type StoredIngredientGapHint } from "@etisk-mat/domain";
import { validate } from "@etisk-mat/validation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryValidationError } from "../errors";
import {
  fromIngredientGapHintRow,
  type IngredientGapHintRowStore,
} from "./ingredientGapHintRow";
import { createSupabaseIngredientGapHintStore } from "./ingredientGapHintStore";

/**
 * Repository for «fyll hull»-hint (`IngredientGapHint`, Fase 5), backet av `ingredient_gap_hints`.
 * Ett innslag per hull (ingrediens + dimensjon). `upsert` validerer mot Zod FØR skriving.
 */
export class SupabaseIngredientGapHintRepository {
  private readonly store: IngredientGapHintRowStore;
  private readonly name = "IngredientGapHint";

  constructor(store: IngredientGapHintRowStore) {
    this.store = store;
  }

  static fromSupabaseClient(client: SupabaseClient): SupabaseIngredientGapHintRepository {
    return new SupabaseIngredientGapHintRepository(createSupabaseIngredientGapHintStore(client));
  }

  /** Validerer og lagrer (upsert) ÉN hint. Returnerer den validerte hinten. */
  async upsert(hint: unknown): Promise<IngredientGapHint> {
    const result = validate(IngredientGapHint, hint);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    await this.store.upsertHint(result.data);
    return result.data;
  }

  /** Sletter ÉN hint (admin trekker tilbake). */
  async delete(ingredientId: string, dimension: string): Promise<void> {
    await this.store.deleteHint(ingredientId, dimension);
  }

  /** Henter alle hint (nyeste først), validert. */
  async list(): Promise<StoredIngredientGapHint[]> {
    const rows = await this.store.selectAll();
    return rows.map(fromIngredientGapHintRow);
  }
}
