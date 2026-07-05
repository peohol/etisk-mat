import { FoodCategory, IngredientCategoryPlacement } from "@etisk-mat/domain";

/**
 * Rad i `food_categories` (snake_case) – én admin-redigerbar matvarekategori. `agent_instructions` og
 * `semantic_key` er nullable. `created_at`/`updated_at` er row-metadata satt av DB-en (domeneobjektet
 * har ingen timestamps).
 */
export interface FoodCategoryRow {
  id: string;
  name: string;
  sort_order: number;
  agent_instructions: string | null;
  semantic_key: string | null;
  is_protected: boolean;
  created_at: string;
  updated_at: string;
}

/** Rad i `ingredient_category_placements` (snake_case) – én eksplisitt ingrediens→kategori-plassering. */
export interface IngredientCategoryPlacementRow {
  ingredient_id: string;
  food_category_id: string;
  created_at: string;
  updated_at: string;
}

/**
 * Lagringsuavhengig port for matvarekategoriene og de eksplisitte plasseringene (ett aggregat – de er
 * tett koblet: sletting av en kategori flytter plasseringene). Skriving går via atomiske RPC-er.
 */
export interface FoodCategoryRowStore {
  selectAllCategories(): Promise<FoodCategoryRow[]>;
  /** Oppretter en ny kategori nederst; returnerer den nye raden (med generert id). */
  createCategory(name: string): Promise<FoodCategoryRow>;
  renameCategory(id: string, name: string): Promise<void>;
  /** Setter rekkefølgen = posisjonen i `ids` (0-indeksert). */
  reorderCategories(ids: string[]): Promise<void>;
  /** Setter (eller tømmer, ved null) fritekst-instruksen til agenter. */
  setAgentInstructions(id: string, instructions: string | null): Promise<void>;
  /** Sletter en kategori; DB-en flytter berørte plasseringer til «Annet» (beskyttet kan ikke slettes). */
  deleteCategory(id: string): Promise<void>;
  selectAllPlacements(): Promise<IngredientCategoryPlacementRow[]>;
  /** Upsert av ÉN plassering (atomisk). */
  setPlacement(ingredientId: string, foodCategoryId: string): Promise<void>;
  /** Fjerner ÉN plassering (no-op hvis den ikke finnes). */
  deletePlacement(ingredientId: string): Promise<void>;
}

/** Mapper en lagret rad til en validert `FoodCategory`. */
export function fromFoodCategoryRow(row: FoodCategoryRow): FoodCategory {
  return FoodCategory.parse({
    id: row.id,
    name: row.name,
    sortOrder: row.sort_order,
    ...(row.agent_instructions !== null ? { agentInstructions: row.agent_instructions } : {}),
    ...(row.semantic_key !== null ? { semanticKey: row.semantic_key } : {}),
    isProtected: row.is_protected,
  });
}

/** Mapper en lagret rad til en validert `IngredientCategoryPlacement`. */
export function fromIngredientCategoryPlacementRow(
  row: IngredientCategoryPlacementRow,
): IngredientCategoryPlacement {
  return IngredientCategoryPlacement.parse({
    ingredientId: row.ingredient_id,
    foodCategoryId: row.food_category_id,
  });
}
