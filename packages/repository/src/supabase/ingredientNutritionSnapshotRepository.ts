import {
  NewIngredientNutritionSnapshot,
  type IngredientNutritionSnapshot,
  type SnapshotUse,
} from "@etisk-mat/matvaretabellen";
import { validate } from "@etisk-mat/validation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryValidationError } from "../errors";
import {
  createSupabaseVersionedSnapshotStore,
  type VersionedSnapshotRowStore,
} from "./versionedSnapshotStore";

/** Rad i `ingredient_nutrition_snapshots` (snake_case). */
export interface IngredientNutritionSnapshotRow {
  id: string;
  ingredient_id: string;
  ingredient_name: string;
  source_record_id: string;
  food_id: string;
  food_name: string;
  snapshot_row: unknown;
  source_codes: unknown;
  origin: string;
  lookup_key: string;
  /** «same_food» eller «proxy» (#683). Mangler i rader lest før kolonnen fantes. */
  nutrition_match?: string;
  /** Hva raden brukes til (#723). Mangler i rader lest før kolonnen fantes; da er det næring. */
  used_for?: string;
  rationale: string;
  created_by: string;
  created_at: string;
  retracted_at: string | null;
  retracted_reason: string | null;
}

export type IngredientNutritionSnapshotRowStore =
  VersionedSnapshotRowStore<IngredientNutritionSnapshotRow>;

/** Mapper en lagret rad tilbake til en validert rad (rådataen valideres på nytt ved lesing). */
export function fromIngredientNutritionSnapshotRow(
  row: IngredientNutritionSnapshotRow,
): IngredientNutritionSnapshot {
  const parsed = NewIngredientNutritionSnapshot.parse({
    ingredientId: row.ingredient_id,
    ingredientName: row.ingredient_name,
    sourceRecordId: row.source_record_id,
    foodId: row.food_id,
    foodName: row.food_name,
    row: row.snapshot_row,
    sourceCodes: row.source_codes,
    origin: row.origin,
    lookupKey: row.lookup_key,
    ...(row.nutrition_match ? { nutritionMatch: row.nutrition_match } : {}),
    ...(row.used_for ? { usedFor: row.used_for } : {}),
    rationale: row.rationale,
    createdBy: row.created_by,
  });
  return { ...parsed, id: row.id, createdAt: row.created_at };
}

/**
 * Repository for versjonerte, uforanderlige næringsrader fra Matvaretabellen (ADR 0185). `insert`
 * validerer mot Zod før lagring (prinsipp 3); en rad endres aldri, den kan bare trekkes tilbake. En rad
 * som ikke lenger validerer ved lesing, hoppes over (og telles ikke som næring).
 */
export class SupabaseIngredientNutritionSnapshotRepository {
  private readonly name = "IngredientNutritionSnapshot";

  constructor(private readonly store: IngredientNutritionSnapshotRowStore) {}

  static fromSupabaseClient(client: SupabaseClient): SupabaseIngredientNutritionSnapshotRepository {
    return new SupabaseIngredientNutritionSnapshotRepository(
      createSupabaseVersionedSnapshotStore<IngredientNutritionSnapshotRow>(client, {
        table: "ingredient_nutrition_snapshots",
        currentView: "ingredient_nutrition_snapshots_current",
        insertRpc: "insert_ingredient_nutrition_snapshot",
        retractRpc: "retract_ingredient_nutrition_snapshot",
        orderBy: "ingredient_id",
      }),
    );
  }

  /** Validerer og legger inn én ny rad. Returnerer den nye radens id. */
  async insert(snapshot: unknown): Promise<string> {
    const result = validate(NewIngredientNutritionSnapshot, snapshot);
    if (!result.ok) throw new RepositoryValidationError(this.name, result.issues);
    return this.store.insertSnapshot(result.data);
  }

  /** Trekker én rad tilbake (én gang). */
  async retract(id: string, reason: string): Promise<boolean> {
    return this.store.retractSnapshot(id, reason);
  }

  /**
   * Gjeldende rad per ingrediens og bruk (nyeste som ikke er trukket tilbake). Uten `uses` bare
   * næringsradene, så en lånt vekt aldri leses som ingrediensens næring.
   */
  async listCurrent(
    uses: readonly SnapshotUse[] = ["nutrition"],
  ): Promise<IngredientNutritionSnapshot[]> {
    const rows: IngredientNutritionSnapshot[] = [];
    for (const row of await this.store.selectCurrent()) {
      try {
        const snapshot = fromIngredientNutritionSnapshotRow(row);
        if (uses.includes(snapshot.usedFor)) rows.push(snapshot);
      } catch {
        // Ugyldig rad: telles ikke (fail closed), men stopper ikke resten.
      }
    }
    return rows;
  }
}
