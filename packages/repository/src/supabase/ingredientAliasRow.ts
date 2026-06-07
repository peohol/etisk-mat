import { IngredientAlias, type SourceMetadata } from "@etisk-mat/domain";

/** Rad i `ingredient_aliases`-tabellen (snake_case). Valgfri kilde normalisert til snapshot-id. */
export interface IngredientAliasRow {
  id: string;
  ingredient_id: string;
  alias: string;
  locale: string;
  source_snapshot_id: string | null;
}

/** Lagringsuavhengig port for rad-I/O mot `ingredient_aliases`. */
export interface IngredientAliasRowStore {
  insert(row: IngredientAliasRow): Promise<void>;
  upsert(row: IngredientAliasRow): Promise<void>;
  selectById(id: string): Promise<IngredientAliasRow | null>;
  selectAll(): Promise<IngredientAliasRow[]>;
  selectByIngredientId(ingredientId: string): Promise<IngredientAliasRow[]>;
  deleteById(id: string): Promise<boolean>;
}

/** Mapper en validert IngredientAlias til en databaserad. Innebygd `source` lagres ikke her. */
export function toIngredientAliasRow(alias: IngredientAlias): IngredientAliasRow {
  return {
    id: alias.id,
    ingredient_id: alias.ingredientId,
    alias: alias.alias,
    locale: alias.locale,
    source_snapshot_id: alias.source?.id ?? null,
  };
}

/**
 * Mapper en databaserad tilbake til en validert IngredientAlias. `source` må oppgis når
 * `row.source_snapshot_id` er satt (oppløst snapshot); ellers utelates den.
 */
export function fromIngredientAliasRow(
  row: IngredientAliasRow,
  source?: SourceMetadata,
): IngredientAlias {
  return IngredientAlias.parse({
    id: row.id,
    ingredientId: row.ingredient_id,
    alias: row.alias,
    locale: row.locale,
    source,
  });
}
