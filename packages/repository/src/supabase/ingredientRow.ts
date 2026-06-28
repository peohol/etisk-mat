import { Ingredient } from "@etisk-mat/domain";

/** Rad i `ingredients`-tabellen (snake_case). evidenceIds ligger i koblingstabellen. */
export interface IngredientRow {
  id: string;
  canonical_name: string;
  slug: string;
  category: string;
  density_gram_per_ml: number | null;
  gram_per_piece: number | null;
  description: string | null;
  status: string;
  is_example_data: boolean;
  provenance_run_id: string | null;
  created_at: string;
  updated_at: string;
}

/** En ingrediensrad sammen med dens bevis-id-er (fra `ingredient_evidence`). */
export interface StoredIngredient {
  row: IngredientRow;
  evidenceIds: string[];
}

/**
 * Lagringsuavhengig port for `ingredients` + `ingredient_evidence`. Bevis-koblingen
 * bundles med raden, slik at repository-laget kan behandle ingrediensen som ett aggregat.
 */
export interface IngredientRowStore {
  insert(row: IngredientRow, evidenceIds: string[]): Promise<void>;
  upsert(row: IngredientRow, evidenceIds: string[]): Promise<void>;
  selectById(id: string): Promise<StoredIngredient | null>;
  selectAll(): Promise<StoredIngredient[]>;
  deleteById(id: string): Promise<boolean>;
}

// `ingredients`-raden er en BEVISST DELPROJEKSJON: avledede/strukturerte ingrediensfelter som hentes
// fra det bundlede korpuset (`@etisk-mat/matvaretabellen` + ingrediens-utkast) persisteres IKKE her –
// `diet`, `aliases`, og `gramPerCountedUnit` (delenhets-standardvekter, ADR 0123). De er kildebelagte
// fra Matvaretabellens porsjonsdata og leses av masse-/visningslaget fra bundlet, ikke via Supabase
// (samme «dropp trygt»-mønster som parser-feltene i ADR 0099). En egen jsonb-kolonne kan legges til hvis
// en framtidig flyt trenger å round-trippe dem GJENNOM Supabase; til da er utelatelsen tilsiktet, ikke stille.

/** Mapper en validert Ingredient til en databaserad (uten evidenceIds – de ligger i koblingstabell). */
export function toIngredientRow(ingredient: Ingredient): IngredientRow {
  return {
    id: ingredient.id,
    canonical_name: ingredient.canonicalName,
    slug: ingredient.slug,
    category: ingredient.category,
    density_gram_per_ml: ingredient.densityGramPerMl ?? null,
    gram_per_piece: ingredient.gramPerPiece ?? null,
    description: ingredient.description ?? null,
    status: ingredient.status,
    is_example_data: ingredient.isExampleData,
    provenance_run_id: ingredient.provenanceRunId ?? null,
    created_at: ingredient.createdAt,
    updated_at: ingredient.updatedAt,
  };
}

/** Mapper en databaserad + bevis-id-er tilbake til en validert Ingredient. */
export function fromIngredientRow(row: IngredientRow, evidenceIds: string[]): Ingredient {
  return Ingredient.parse({
    id: row.id,
    canonicalName: row.canonical_name,
    slug: row.slug,
    category: row.category,
    densityGramPerMl: row.density_gram_per_ml ?? undefined,
    gramPerPiece: row.gram_per_piece ?? undefined,
    description: row.description ?? undefined,
    evidenceIds,
    provenanceRunId: row.provenance_run_id ?? undefined,
    status: row.status,
    isExampleData: row.is_example_data,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}
