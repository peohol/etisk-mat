import { IngredientDisplayOverride } from "@etisk-mat/domain";
import { validate } from "@etisk-mat/validation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryValidationError } from "../errors";
import {
  fromIngredientDisplayOverrideRow,
  type IngredientDisplayOverrideRowStore,
} from "./ingredientDisplayOverrideRow";
import { createSupabaseIngredientDisplayOverrideStore } from "./ingredientDisplayOverrideStore";

/**
 * Repository for visningsoverlegg (`IngredientDisplayOverride`, ADR 0152-mønster), backet av
 * `ingredient_display_overrides`. Et globalt register med ÉT overlegg per ingrediens (`ingredientId`).
 *
 * IKKE UUID-policy: `ingredientId` er en korpus-/utkast-id på fixture-form (f.eks. `ing-mvt-melk`),
 * aldri UUID.
 *
 * Kontrakt for `upsert`: validerer mot Zod (`IngredientDisplayOverride`) – minst ett av
 * `displayName`/`category` må være satt, og `category` er bundet til `IngredientCategory`-vokabularet.
 * DB-en har speilende CHECK-er som ekstra forsvar.
 */
export class SupabaseIngredientDisplayOverrideRepository {
  private readonly store: IngredientDisplayOverrideRowStore;
  private readonly name = "IngredientDisplayOverride";

  constructor(store: IngredientDisplayOverrideRowStore) {
    this.store = store;
  }

  static fromSupabaseClient(client: SupabaseClient): SupabaseIngredientDisplayOverrideRepository {
    return new SupabaseIngredientDisplayOverrideRepository(
      createSupabaseIngredientDisplayOverrideStore(client),
    );
  }

  /** Validerer og lagrer (upsert) ÉT overlegg. Returnerer det validerte overlegget. */
  async upsert(override: unknown): Promise<IngredientDisplayOverride> {
    const result = validate(IngredientDisplayOverride, override);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    await this.store.upsertDisplayOverride(result.data);
    return result.data;
  }

  /** Sletter ÉT overlegg (atomisk, no-op hvis det ikke finnes). */
  async delete(ingredientId: string): Promise<void> {
    await this.store.deleteDisplayOverride(ingredientId);
  }

  /** Henter alle lagrede overlegg, ordnet etter ingrediens-id. */
  async list(): Promise<IngredientDisplayOverride[]> {
    const rows = await this.store.selectAll();
    return rows.map(fromIngredientDisplayOverrideRow);
  }
}
