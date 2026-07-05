import { IngredientDisplayOverride } from "@etisk-mat/domain";

/**
 * Rad i `ingredient_display_overrides` (snake_case) – ÉT visningsoverlegg (navn/kategori) per ingrediens
 * (ADR 0152-mønster). `display_name`/`category` er nullable (minst ett satt, håndhevet av en DB-CHECK og
 * domeneskjemaet). `created_at`/`updated_at` er row-metadata satt av DB-en (domeneobjektet har ingen
 * timestamps).
 */
export interface IngredientDisplayOverrideRow {
  ingredient_id: string;
  display_name: string | null;
  category: string | null;
  created_at: string;
  updated_at: string;
}

/** Lagringsuavhengig port for `ingredient_display_overrides` (visningsoverlegg som et globalt register). */
export interface IngredientDisplayOverrideRowStore {
  /**
   * Setter inn / oppdaterer ÉT overlegg atomisk (upsert på `ingredient_id`, samtidighetstrygt – ingen
   * les-endre-skriv). `override` er en validert `IngredientDisplayOverride` (domeneform, camelCase);
   * RPC-en plukker feltene rett fra jsonb og setter timestamps med `now()`.
   */
  upsertDisplayOverride(override: unknown): Promise<void>;
  /** Sletter ÉT overlegg (no-op hvis det ikke finnes) – tilbakestiller til seed-navn/-kategori. */
  deleteDisplayOverride(ingredientId: string): Promise<void>;
  /** Henter alle overlegg, ordnet etter ingrediens-id. */
  selectAll(): Promise<IngredientDisplayOverrideRow[]>;
}

/** Mapper en lagret rad tilbake til et validert `IngredientDisplayOverride`. */
export function fromIngredientDisplayOverrideRow(
  row: IngredientDisplayOverrideRow,
): IngredientDisplayOverride {
  return IngredientDisplayOverride.parse({
    ingredientId: row.ingredient_id,
    ...(row.display_name !== null ? { displayName: row.display_name } : {}),
    ...(row.category !== null ? { category: row.category } : {}),
  });
}
