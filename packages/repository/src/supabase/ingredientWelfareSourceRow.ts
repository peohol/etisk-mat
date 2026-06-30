import { IngredientWelfareSource } from "@etisk-mat/domain";

/**
 * Rad i `ingredient_welfare_sources` (snake_case) – ÉN kildedyr-klassifisering per ingrediens
 * (ADR 0131-speil / ADR 0136/0138). `provenance_run_id` er nullable (satt når en agent-kjøring foreslo
 * klassifiseringen, ADR 0138; null for kode-seedede/manuelle). `created_at`/`updated_at` er row-metadata
 * satt av DB-en (domeneobjektet har ingen timestamps).
 */
export interface IngredientWelfareSourceRow {
  ingredient_id: string;
  source_animal: string;
  rationale: string;
  provenance_run_id: string | null;
  created_at: string;
  updated_at: string;
}

/** Lagringsuavhengig port for `ingredient_welfare_sources` (kildedyr som et globalt register). */
export interface IngredientWelfareSourceRowStore {
  /**
   * Setter inn / oppdaterer ÉN klassifisering atomisk (upsert på `ingredient_id`, samtidighetstrygt –
   * ingen les-endre-skriv). `welfare` er en validert `IngredientWelfareSource` (domeneform, camelCase);
   * RPC-en plukker feltene rett fra jsonb og setter timestamps med `now()`.
   */
  upsertWelfareSource(welfare: unknown): Promise<void>;
  /** Sletter ÉN klassifisering (no-op hvis den ikke finnes). */
  deleteWelfareSource(ingredientId: string): Promise<void>;
  /** Henter alle klassifiseringer, ordnet etter ingrediens-id. */
  selectAll(): Promise<IngredientWelfareSourceRow[]>;
}

/** Mapper en lagret rad tilbake til en validert `IngredientWelfareSource`. */
export function fromIngredientWelfareSourceRow(
  row: IngredientWelfareSourceRow,
): IngredientWelfareSource {
  return IngredientWelfareSource.parse({
    ingredientId: row.ingredient_id,
    sourceAnimal: row.source_animal,
    rationale: row.rationale,
    ...(row.provenance_run_id !== null ? { provenanceRunId: row.provenance_run_id } : {}),
  });
}
