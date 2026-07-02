import { RecipeOverride } from "@etisk-mat/domain";

/**
 * Rad i `recipe_overrides` (snake_case) – ÉT admin-overlegg per oppskrift (ADR 0132). `ingredients` er
 * jsonb (array av RecipeIngredient, camelCase). `updated_by` er nullable (best-effort aktør).
 * `created_at`/`updated_at` er row-metadata satt av DB-en.
 */
export interface RecipeOverrideRow {
  recipe_id: string;
  ingredients: unknown;
  /** Valgfri presentasjonsoverstyring (steg/utstyr/detaljer, ADR 0152). Nullable jsonb. */
  presentation: unknown;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Lagringsuavhengig port for `recipe_overrides`. */
export interface RecipeOverrideRowStore {
  /**
   * Setter inn / oppdaterer ÉT overlegg atomisk (upsert på `recipe_id`, samtidighetstrygt). `override`
   * er en validert `RecipeOverride` (domeneform, camelCase); RPC-en plukker feltene fra jsonb og setter
   * timestamps med `now()`.
   */
  upsertOverride(override: unknown): Promise<void>;
  /** Sletter ÉT overlegg (no-op hvis det ikke finnes). */
  deleteOverride(recipeId: string): Promise<void>;
  /** Henter alle overlegg, ordnet etter oppskrift-id. */
  selectAll(): Promise<RecipeOverrideRow[]>;
  /** Henter overlegget for ÉN oppskrift, eller `null` (lese-stien, slice 3). */
  selectByRecipeId(recipeId: string): Promise<RecipeOverrideRow | null>;
}

/** Mapper en lagret rad tilbake til et validert `RecipeOverride`. */
export function fromRecipeOverrideRow(row: RecipeOverrideRow): RecipeOverride {
  return RecipeOverride.parse({
    recipeId: row.recipe_id,
    ingredients: row.ingredients,
    ...(row.presentation !== null && row.presentation !== undefined
      ? { presentation: row.presentation }
      : {}),
    ...(row.updated_by !== null ? { updatedBy: row.updated_by } : {}),
  });
}
