import { NewIngredientPriceSnapshot, type IngredientPriceSnapshot } from "@etisk-mat/domain";
import { validate } from "@etisk-mat/validation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryValidationError } from "../errors";
import {
  fromIngredientPriceSnapshotRow,
  type IngredientPriceSnapshotRowStore,
} from "./ingredientPriceSnapshotRow";
import { createSupabaseIngredientPriceSnapshotStore } from "./ingredientPriceSnapshotStore";

/**
 * Repository for versjonerte, uforanderlige prisrader (ADR 0177, pris). `insert` validerer mot Zod før
 * lagring (prinsipp 3); en rad endres aldri, den kan bare trekkes tilbake.
 */
export class SupabaseIngredientPriceSnapshotRepository {
  private readonly name = "IngredientPriceSnapshot";

  constructor(private readonly store: IngredientPriceSnapshotRowStore) {}

  static fromSupabaseClient(client: SupabaseClient): SupabaseIngredientPriceSnapshotRepository {
    return new SupabaseIngredientPriceSnapshotRepository(
      createSupabaseIngredientPriceSnapshotStore(client),
    );
  }

  /** Validerer og legger inn én ny prisversjon. Returnerer den nye radens id. */
  async insert(snapshot: unknown): Promise<string> {
    const result = validate(NewIngredientPriceSnapshot, snapshot);
    if (!result.ok) throw new RepositoryValidationError(this.name, result.issues);
    return this.store.insertSnapshot(result.data);
  }

  /** Trekker én rad tilbake (én gang). `false` når den ikke fantes eller alt var trukket tilbake. */
  async retract(id: string, reason: string): Promise<boolean> {
    return this.store.retractSnapshot(id, reason);
  }

  /** Om en bestemt versjon er trukket tilbake (`null` når den ikke finnes). */
  async isRetracted(id: string): Promise<boolean | null> {
    return this.store.selectRetracted(id);
  }

  /** Gjeldende prisversjon per ingrediens (nyeste som ikke er trukket tilbake). */
  async listCurrent(): Promise<IngredientPriceSnapshot[]> {
    return (await this.store.selectCurrent()).map(fromIngredientPriceSnapshotRow);
  }
}
