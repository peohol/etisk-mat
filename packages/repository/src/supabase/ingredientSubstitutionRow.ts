import { IngredientSubstitution } from "@etisk-mat/domain";

/**
 * Rad i `ingredient_substitutions` (snake_case). Liste-/strukturfelt (`alternatives`, `source`) er
 * `jsonb`. `provenance_run_id` er radmetadata for hvilken kjøring som produserte substitusjonen og
 * speiler domenets valgfrie `provenanceRunId`.
 */
export interface IngredientSubstitutionRow {
  id: string;
  recipe_id: string;
  recipe_ingredient_position: number;
  alternatives: unknown;
  rationale: string | null;
  confidence: number;
  source: unknown;
  provenance_run_id: string | null;
  status: string;
  is_example_data: boolean;
  created_at: string;
  updated_at: string;
}

/** Lagringsuavhengig port for `ingredient_substitutions` (substitusjoner som en per-oppskrift-samling). */
export interface IngredientSubstitutionRowStore {
  /**
   * Erstatter ALLE substitusjoner for en oppskrift atomisk. `substitutions` er validerte
   * `IngredientSubstitution` (domeneform, camelCase) – RPC-en plukker feltene rett fra jsonb.
   */
  replaceSubstitutions(recipeId: string, substitutions: unknown[]): Promise<void>;
  /**
   * Setter inn ÉN substitusjon atomisk (samtidighetstrygt append – ingen les-endre-skriv). `substitution`
   * er en validert `IngredientSubstitution` (domeneform). RPC-en validerer linjeposisjonen i samme transaksjon.
   */
  addSubstitution(recipeId: string, substitution: unknown): Promise<void>;
  /** Sletter ÉN substitusjon atomisk (enkeltrad-DELETE) – samtidighetstrygt, rører ingen andre rader. */
  deleteSubstitution(recipeId: string, substitutionId: string): Promise<void>;
  selectByRecipeId(recipeId: string): Promise<IngredientSubstitutionRow[]>;
  /** Posisjonene i `recipe_ingredients` for oppskriften (til pre-sjekk av linjereferanser). */
  selectIngredientPositions(recipeId: string): Promise<number[]>;
}

/** Mapper en lagret rad tilbake til en validert `IngredientSubstitution`. */
export function fromIngredientSubstitutionRow(
  row: IngredientSubstitutionRow,
): IngredientSubstitution {
  return IngredientSubstitution.parse({
    id: row.id,
    recipeId: row.recipe_id,
    recipeIngredientPosition: row.recipe_ingredient_position,
    alternatives: Array.isArray(row.alternatives) ? row.alternatives : [],
    ...(row.rationale !== null ? { rationale: row.rationale } : {}),
    confidence: row.confidence,
    source: row.source,
    ...(row.provenance_run_id !== null ? { provenanceRunId: row.provenance_run_id } : {}),
    status: row.status,
    isExampleData: row.is_example_data,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}
