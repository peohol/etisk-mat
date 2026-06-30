import { IngredientWelfareSource } from "@etisk-mat/domain";
import { validate } from "@etisk-mat/validation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryValidationError } from "../errors";
import {
  fromIngredientWelfareSourceRow,
  type IngredientWelfareSourceRowStore,
} from "./ingredientWelfareSourceRow";
import { createSupabaseIngredientWelfareSourceStore } from "./ingredientWelfareSourceStore";

/**
 * Repository for kildedyr-klassifiseringer (`IngredientWelfareSource`, ADR 0131-speil / ADR 0136/0138),
 * backet av `ingredient_welfare_sources`. Et globalt register med ÉN klassifisering per ingrediens
 * (`ingredientId`).
 *
 * IKKE UUID-policy: `ingredientId` er en korpus-/utkast-id på fixture-form (f.eks. `ing-mvt-cheddar`),
 * aldri UUID. `provenanceRunId` (når satt) sporer til agent-kjøringen og valideres av domeneskjemaet.
 *
 * Kontrakt for `upsert`: validerer mot Zod (`IngredientWelfareSource`) – `sourceAnimal` bundet til
 * `WelfareSourceAnimal`-vokabularet, så et oppdiktet/ikke-rubrikk-dekt dyr avvises (prinsipp 3/9). DB-en
 * har en speilende CHECK som ekstra forsvar.
 */
export class SupabaseIngredientWelfareSourceRepository {
  private readonly store: IngredientWelfareSourceRowStore;
  private readonly name = "IngredientWelfareSource";

  constructor(store: IngredientWelfareSourceRowStore) {
    this.store = store;
  }

  static fromSupabaseClient(client: SupabaseClient): SupabaseIngredientWelfareSourceRepository {
    return new SupabaseIngredientWelfareSourceRepository(
      createSupabaseIngredientWelfareSourceStore(client),
    );
  }

  /** Validerer og lagrer (upsert) ÉN klassifisering. Returnerer den validerte klassifiseringen. */
  async upsert(welfare: unknown): Promise<IngredientWelfareSource> {
    const result = validate(IngredientWelfareSource, welfare);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    await this.store.upsertWelfareSource(result.data);
    return result.data;
  }

  /** Sletter ÉN klassifisering (atomisk, no-op hvis den ikke finnes). */
  async delete(ingredientId: string): Promise<void> {
    await this.store.deleteWelfareSource(ingredientId);
  }

  /** Henter alle lagrede klassifiseringer, ordnet etter ingrediens-id. */
  async list(): Promise<IngredientWelfareSource[]> {
    const rows = await this.store.selectAll();
    return rows.map(fromIngredientWelfareSourceRow);
  }
}
