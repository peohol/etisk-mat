// `pg`-backede implementasjoner av repository-lagets STORE-porter, for integrasjonstest mot
// ephemeral Postgres. De er BEVISST tynne og speiler `createSupabase*Store`: skriving som krever
// atomisitet går via de SAMME Postgres-RPC-funksjonene migrasjonene definerer
// (`insert/upsert_ingredient_with_evidence`, `*_attribute_provenance`, `*_provenance_run`), og
// enkle tabeller skrives/leses direkte. Slik kjøres de EKTE repository-klassene
// (validering/policy/referansesjekk/rad-mapping) + den EKTE SQL-en mot et ekte skjema, uten
// PostgREST/live Supabase.
//
// Dette er testinfrastruktur (ikke eksportert fra pakkens index, ikke en produksjonsklient).

import type { Pool as PgPool } from "pg";
import type { QueryResultRow } from "pg";
import { DuplicateEntityError, RepositoryError } from "../errors";
import { createReferenceChecker } from "../supabase/referenceChecker";
import type {
  EvidenceReferenceChecker,
  IngredientReferenceChecker,
  ReferenceChecker,
  SourceRecordReferenceChecker,
  SourceSnapshotReferenceChecker,
} from "../supabase/referenceChecker";
import type { ProvenanceRunReferenceChecker } from "../supabase/provenanceRunReferenceChecker";
import type { SourceRecordRow, SourceRecordRowStore } from "../supabase/sourceRecordRow";
import type { SourceSnapshotRow, SourceSnapshotRowStore } from "../supabase/sourceSnapshotRow";
import type { EvidenceItemRow, EvidenceItemRowStore } from "../supabase/evidenceItemRow";
import type {
  IngredientRow,
  IngredientRowStore,
  StoredIngredient,
} from "../supabase/ingredientRow";
import type {
  AttributeProvenanceRow,
  AttributeProvenanceRowStore,
  AttributeReferenceChecker,
  StoredAttributeProvenance,
} from "../supabase/attributeProvenanceRow";
import type {
  AgentOutputRow,
  AgentStepRow,
  ProvenanceRunRow,
  ProvenanceRunRowStore,
  ProvenanceRunWrite,
} from "../supabase/provenanceRunRow";
import type {
  RecipeIngredientRow,
  RecipeRow,
  RecipeRowStore,
  StoredRecipe,
} from "../supabase/recipeRow";
import { SupabaseSourceRecordRepository } from "../supabase/sourceRecordRepository";
import { SupabaseSourceSnapshotRepository } from "../supabase/sourceSnapshotRepository";
import { SupabaseEvidenceItemRepository } from "../supabase/evidenceItemRepository";
import { SupabaseIngredientRepository } from "../supabase/ingredientRepository";
import { SupabaseAttributeProvenanceRepository } from "../supabase/attributeProvenanceRepository";
import { SupabaseProvenanceRunRepository } from "../supabase/provenanceRunRepository";
import { SupabaseRecipeRepository } from "../supabase/recipeRepository";

const UNIQUE_VIOLATION = "23505";

/** Mapper en skrivefeil: PK-konflikt (23505) → DuplicateEntityError, ellers videre som-den-er. */
function mapWriteError(error: unknown, entityName: string, id: string): Error {
  if (
    error !== null &&
    typeof error === "object" &&
    "code" in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  ) {
    return new DuplicateEntityError(entityName, id);
  }
  return error instanceof Error ? error : new RepositoryError(String(error));
}

/**
 * Generisk rad-store for enkle én-tabells-entiteter (source_records, source_snapshots,
 * evidence_items). Kolonner utledes fra rad-objektets nøkler (snake_case = kolonnenavn).
 */
function createPgRowStore<Row extends QueryResultRow & { id: string }>(
  pool: PgPool,
  table: string,
  entityName: string,
) {
  return {
    async insert(row: Row): Promise<void> {
      const columns = Object.keys(row);
      const values = Object.values(row);
      const placeholders = columns.map((_, index) => `$${index + 1}`).join(", ");
      try {
        await pool.query(
          `insert into ${table} (${columns.join(", ")}) values (${placeholders})`,
          values,
        );
      } catch (error) {
        throw mapWriteError(error, entityName, row.id);
      }
    },
    async upsert(row: Row): Promise<void> {
      const columns = Object.keys(row);
      const values = Object.values(row);
      const placeholders = columns.map((_, index) => `$${index + 1}`).join(", ");
      const updates = columns
        .filter((column) => column !== "id")
        .map((column) => `${column} = excluded.${column}`)
        .join(", ");
      try {
        await pool.query(
          `insert into ${table} (${columns.join(", ")}) values (${placeholders}) ` +
            `on conflict (id) do update set ${updates}`,
          values,
        );
      } catch (error) {
        throw mapWriteError(error, entityName, row.id);
      }
    },
    async selectById(id: string): Promise<Row | null> {
      const result = await pool.query<Row>(`select * from ${table} where id = $1`, [id]);
      return result.rows[0] ?? null;
    },
    async selectAll(): Promise<Row[]> {
      const result = await pool.query<Row>(`select * from ${table}`);
      return result.rows;
    },
    async deleteById(id: string): Promise<boolean> {
      const result = await pool.query(`delete from ${table} where id = $1 returning id`, [id]);
      return (result.rowCount ?? 0) > 0;
    },
  };
}

/** Lett eksistens-sjekk mot en id-kolonne (speiler `referenceChecker.ts`). */
async function rowExists(pool: PgPool, table: string, id: string): Promise<boolean> {
  const result = await pool.query(`select 1 from ${table} where id = $1 limit 1`, [id]);
  return (result.rowCount ?? 0) > 0;
}

/** Ingredient-store: atomisk skriving via RPC, lesing av rad + bevis-koblinger direkte. */
function createPgIngredientStore(pool: PgPool): IngredientRowStore {
  return {
    async insert(row: IngredientRow, evidenceIds: string[]): Promise<void> {
      try {
        await pool.query("select insert_ingredient_with_evidence($1::jsonb, $2::uuid[])", [
          JSON.stringify(row),
          evidenceIds,
        ]);
      } catch (error) {
        throw mapWriteError(error, "Ingredient", row.id);
      }
    },
    async upsert(row: IngredientRow, evidenceIds: string[]): Promise<void> {
      try {
        await pool.query("select upsert_ingredient_with_evidence($1::jsonb, $2::uuid[])", [
          JSON.stringify(row),
          evidenceIds,
        ]);
      } catch (error) {
        throw mapWriteError(error, "Ingredient", row.id);
      }
    },
    async selectById(id: string): Promise<StoredIngredient | null> {
      const result = await pool.query<IngredientRow>("select * from ingredients where id = $1", [
        id,
      ]);
      const row = result.rows[0] ?? null;
      if (row === null) return null;
      const links = await pool.query<{ evidence_id: string }>(
        "select evidence_id from ingredient_evidence where ingredient_id = $1",
        [id],
      );
      return { row, evidenceIds: links.rows.map((link) => link.evidence_id) };
    },
    async selectAll(): Promise<StoredIngredient[]> {
      const result = await pool.query<IngredientRow>("select * from ingredients");
      const links = await pool.query<{ ingredient_id: string; evidence_id: string }>(
        "select ingredient_id, evidence_id from ingredient_evidence",
      );
      const byIngredient = new Map<string, string[]>();
      for (const link of links.rows) {
        const list = byIngredient.get(link.ingredient_id) ?? [];
        list.push(link.evidence_id);
        byIngredient.set(link.ingredient_id, list);
      }
      return result.rows.map((row) => ({ row, evidenceIds: byIngredient.get(row.id) ?? [] }));
    },
    async deleteById(id: string): Promise<boolean> {
      const result = await pool.query("delete from ingredients where id = $1 returning id", [id]);
      return (result.rowCount ?? 0) > 0;
    },
  };
}

/** AttributeProvenance-store: atomisk skriving via RPC, lesing av rad + bevis-/kilde-koblinger. */
function createPgAttributeProvenanceStore(pool: PgPool): AttributeProvenanceRowStore {
  async function selectLinks(id: string): Promise<{ evidenceIds: string[]; sourceIds: string[] }> {
    const evidence = await pool.query<{ evidence_id: string }>(
      "select evidence_id from attribute_provenance_evidence where attribute_provenance_id = $1",
      [id],
    );
    const sources = await pool.query<{ source_snapshot_id: string }>(
      "select source_snapshot_id from attribute_provenance_sources where attribute_provenance_id = $1",
      [id],
    );
    return {
      evidenceIds: evidence.rows.map((link) => link.evidence_id),
      sourceIds: sources.rows.map((link) => link.source_snapshot_id),
    };
  }

  return {
    async insert(
      row: AttributeProvenanceRow,
      evidenceIds: string[],
      sourceIds: string[],
    ): Promise<void> {
      try {
        await pool.query("select insert_attribute_provenance($1::jsonb, $2::uuid[], $3::uuid[])", [
          JSON.stringify(row),
          evidenceIds,
          sourceIds,
        ]);
      } catch (error) {
        throw mapWriteError(error, "AttributeProvenance", row.id);
      }
    },
    async upsert(
      row: AttributeProvenanceRow,
      evidenceIds: string[],
      sourceIds: string[],
    ): Promise<void> {
      try {
        await pool.query("select upsert_attribute_provenance($1::jsonb, $2::uuid[], $3::uuid[])", [
          JSON.stringify(row),
          evidenceIds,
          sourceIds,
        ]);
      } catch (error) {
        throw mapWriteError(error, "AttributeProvenance", row.id);
      }
    },
    async selectById(id: string): Promise<StoredAttributeProvenance | null> {
      const result = await pool.query<AttributeProvenanceRow>(
        "select * from attribute_provenance where id = $1",
        [id],
      );
      const row = result.rows[0] ?? null;
      if (row === null) return null;
      const { evidenceIds, sourceIds } = await selectLinks(id);
      return { row, evidenceIds, sourceIds };
    },
    async selectAll(): Promise<StoredAttributeProvenance[]> {
      const result = await pool.query<AttributeProvenanceRow>("select * from attribute_provenance");
      const stored: StoredAttributeProvenance[] = [];
      for (const row of result.rows) {
        const { evidenceIds, sourceIds } = await selectLinks(row.id);
        stored.push({ row, evidenceIds, sourceIds });
      }
      return stored;
    },
    async deleteById(id: string): Promise<boolean> {
      const result = await pool.query(
        "delete from attribute_provenance where id = $1 returning id",
        [id],
      );
      return (result.rowCount ?? 0) > 0;
    },
  };
}

/** DB-rad for en oppskriftslinje (med recipe_id/position som lagringen styrer). */
interface RecipeIngredientDbRow extends RecipeIngredientRow {
  recipe_id: string;
  position: number;
}

function toRecipeLine(row: RecipeIngredientDbRow): RecipeIngredientRow {
  return {
    ingredient_id: row.ingredient_id,
    display_quantity: row.display_quantity,
    display_quantity_min: row.display_quantity_min,
    display_unit: row.display_unit,
    canonical_quantity: row.canonical_quantity,
    canonical_unit: row.canonical_unit,
    note: row.note,
    section: row.section,
    optional: row.optional,
    sub_recipe_id: row.sub_recipe_id,
    counted_unit: row.counted_unit,
    form: row.form,
    edible_fraction: row.edible_fraction,
    edible_fraction_food_id: row.edible_fraction_food_id,
    edible_fraction_ean: row.edible_fraction_ean,
    coating_role: row.coating_role,
    line_details: row.line_details,
  };
}

/** Recipe-store: atomisk skriving via RPC (rad + linjer), lesing med linjer ordnet etter position. */
function createPgRecipeStore(pool: PgPool): RecipeRowStore {
  async function selectLines(recipeId: string): Promise<RecipeIngredientRow[]> {
    const result = await pool.query<RecipeIngredientDbRow>(
      "select * from recipe_ingredients where recipe_id = $1 order by position",
      [recipeId],
    );
    return result.rows.map(toRecipeLine);
  }

  return {
    async insert(row: RecipeRow, lines: RecipeIngredientRow[]): Promise<void> {
      try {
        await pool.query("select insert_recipe_with_ingredients($1::jsonb, $2::jsonb)", [
          JSON.stringify(row),
          JSON.stringify(lines),
        ]);
      } catch (error) {
        throw mapWriteError(error, "Recipe", row.id);
      }
    },
    async upsert(row: RecipeRow, lines: RecipeIngredientRow[]): Promise<void> {
      try {
        await pool.query("select upsert_recipe_with_ingredients($1::jsonb, $2::jsonb)", [
          JSON.stringify(row),
          JSON.stringify(lines),
        ]);
      } catch (error) {
        throw mapWriteError(error, "Recipe", row.id);
      }
    },
    async selectById(id: string): Promise<StoredRecipe | null> {
      const result = await pool.query<RecipeRow>("select * from recipes where id = $1", [id]);
      const row = result.rows[0] ?? null;
      if (row === null) return null;
      return { row, lines: await selectLines(id) };
    },
    async selectAll(): Promise<StoredRecipe[]> {
      const result = await pool.query<RecipeRow>("select * from recipes");
      const stored: StoredRecipe[] = [];
      for (const row of result.rows) {
        stored.push({ row, lines: await selectLines(row.id) });
      }
      return stored;
    },
    async deleteById(id: string): Promise<boolean> {
      // recipe_ingredients slettes via ON DELETE CASCADE.
      const result = await pool.query("delete from recipes where id = $1 returning id", [id]);
      return (result.rowCount ?? 0) > 0;
    },
  };
}

interface AgentStepDbRow {
  id: string;
  step_type: string;
  status: string;
  started_at: string | null;
  completed_at: string | null;
  input: AgentStepRow["input"];
  confidence: number | null;
  errors: string[];
  warnings: string[];
  notes: string | null;
}

interface AgentOutputDbRow {
  agent_step_id: string | null;
  schema_name: string;
  schema_version: string;
  validated: boolean;
  validation_errors: string[];
  output_hash: string | null;
  stored_entity_ids: string[];
}

function toOutputRow(row: AgentOutputDbRow): AgentOutputRow {
  return {
    schema_name: row.schema_name,
    schema_version: row.schema_version,
    validated: row.validated,
    validation_errors: row.validation_errors,
    output_hash: row.output_hash,
    stored_entity_ids: row.stored_entity_ids,
  };
}

/** ProvenanceRun-store: atomisk skriving via RPC, lesing reassemblerer aggregatet fra tabellene. */
function createPgProvenanceRunStore(pool: PgPool): ProvenanceRunRowStore {
  async function assemble(runRow: ProvenanceRunRow): Promise<ProvenanceRunWrite> {
    const id = runRow.id;
    const sources = await pool.query<{ source_snapshot_id: string }>(
      "select source_snapshot_id from provenance_run_sources where provenance_run_id = $1",
      [id],
    );
    const evidence = await pool.query<{ evidence_id: string }>(
      "select evidence_id from provenance_run_evidence where provenance_run_id = $1",
      [id],
    );
    const steps = await pool.query<AgentStepDbRow>(
      "select * from agent_steps where provenance_run_id = $1 order by position",
      [id],
    );
    const outputs = await pool.query<AgentOutputDbRow>(
      "select * from agent_outputs where provenance_run_id = $1 order by position",
      [id],
    );

    const stepOutputs = new Map<string, AgentOutputRow>();
    const runOutputs: AgentOutputRow[] = [];
    for (const output of outputs.rows) {
      if (output.agent_step_id !== null) {
        stepOutputs.set(output.agent_step_id, toOutputRow(output));
      } else {
        runOutputs.push(toOutputRow(output));
      }
    }

    const stepRows: AgentStepRow[] = steps.rows.map((step) => ({
      id: step.id,
      step_type: step.step_type,
      status: step.status,
      started_at: step.started_at,
      completed_at: step.completed_at,
      input: step.input,
      confidence: step.confidence,
      errors: step.errors,
      warnings: step.warnings,
      notes: step.notes,
      output: stepOutputs.get(step.id) ?? null,
    }));

    return {
      run: runRow,
      steps: stepRows,
      runOutputs,
      sourceIds: sources.rows.map((source) => source.source_snapshot_id),
      evidenceIds: evidence.rows.map((item) => item.evidence_id),
    };
  }

  return {
    async insert(data: ProvenanceRunWrite): Promise<void> {
      try {
        await pool.query(
          "select insert_provenance_run($1::jsonb, $2::jsonb, $3::jsonb, $4::uuid[], $5::uuid[])",
          [
            JSON.stringify(data.run),
            JSON.stringify(data.steps),
            JSON.stringify(data.runOutputs),
            data.sourceIds,
            data.evidenceIds,
          ],
        );
      } catch (error) {
        throw mapWriteError(error, "ProvenanceRun", data.run.id);
      }
    },
    async upsert(data: ProvenanceRunWrite): Promise<void> {
      try {
        await pool.query(
          "select upsert_provenance_run($1::jsonb, $2::jsonb, $3::jsonb, $4::uuid[], $5::uuid[])",
          [
            JSON.stringify(data.run),
            JSON.stringify(data.steps),
            JSON.stringify(data.runOutputs),
            data.sourceIds,
            data.evidenceIds,
          ],
        );
      } catch (error) {
        throw mapWriteError(error, "ProvenanceRun", data.run.id);
      }
    },
    async selectById(id: string): Promise<ProvenanceRunWrite | null> {
      const result = await pool.query<ProvenanceRunRow>(
        "select * from provenance_runs where id = $1",
        [id],
      );
      const runRow = result.rows[0] ?? null;
      return runRow === null ? null : assemble(runRow);
    },
    async selectAll(): Promise<ProvenanceRunWrite[]> {
      const result = await pool.query<ProvenanceRunRow>("select * from provenance_runs");
      const all: ProvenanceRunWrite[] = [];
      for (const runRow of result.rows) {
        all.push(await assemble(runRow));
      }
      return all;
    },
    async deleteById(id: string): Promise<boolean> {
      const result = await pool.query("delete from provenance_runs where id = $1 returning id", [
        id,
      ]);
      return (result.rowCount ?? 0) > 0;
    },
  };
}

/** Alle repository-portene importen trenger, bygget på samme `pg`-pool (produksjonspolicy: UUID). */
export interface PgRepositories {
  sourceRecords: SupabaseSourceRecordRepository;
  sourceSnapshots: SupabaseSourceSnapshotRepository;
  evidence: SupabaseEvidenceItemRepository;
  ingredients: SupabaseIngredientRepository;
  attributeProvenance: SupabaseAttributeProvenanceRepository;
  provenanceRuns: SupabaseProvenanceRunRepository;
  recipes: SupabaseRecipeRepository;
}

/**
 * Wirer de EKTE Supabase-repository-klassene med `pg`-backede stores/referansesjekk-porter.
 * Standard produksjonspolicy (UUID kreves) – testimporten remappes derfor til UUID-er før den
 * skrives (se `seedMatvaretabellenTestImport`).
 */
export function createPgRepositories(pool: PgPool): PgRepositories {
  const sourceRecordStore = createPgRowStore<SourceRecordRow>(
    pool,
    "source_records",
    "SourceRecord",
  );
  const sourceSnapshotStore = createPgRowStore<SourceSnapshotRow>(
    pool,
    "source_snapshots",
    "SourceSnapshot",
  );
  const evidenceStore = createPgRowStore<EvidenceItemRow>(pool, "evidence_items", "EvidenceItem");
  const ingredientStore = createPgIngredientStore(pool);
  const attributeStore = createPgAttributeProvenanceStore(pool);
  const provenanceRunStore = createPgProvenanceRunStore(pool);
  const recipeStore = createPgRecipeStore(pool);

  // Referansesjekk-porter (samme fabrikk repositoryene bruker for kilde-flyten).
  const references: ReferenceChecker = createReferenceChecker({
    sourceRecords: sourceRecordStore as SourceRecordRowStore,
    sourceSnapshots: sourceSnapshotStore as SourceSnapshotRowStore,
  });
  const sourceRecordChecker: SourceRecordReferenceChecker = references;
  const evidenceChecker: EvidenceReferenceChecker = {
    evidenceExists: (id) => rowExists(pool, "evidence_items", id),
  };
  const provenanceRunChecker: ProvenanceRunReferenceChecker = {
    provenanceRunExists: (id) => rowExists(pool, "provenance_runs", id),
  };
  const sourceSnapshotChecker: SourceSnapshotReferenceChecker = {
    sourceSnapshotExists: (id) => rowExists(pool, "source_snapshots", id),
  };
  const ingredientChecker: IngredientReferenceChecker = {
    ingredientExists: (id) => rowExists(pool, "ingredients", id),
  };
  const attributeReferenceChecker: AttributeReferenceChecker = {
    ...evidenceChecker,
    ...sourceSnapshotChecker,
    ...provenanceRunChecker,
  };

  return {
    sourceRecords: new SupabaseSourceRecordRepository(sourceRecordStore as SourceRecordRowStore),
    sourceSnapshots: new SupabaseSourceSnapshotRepository(
      sourceSnapshotStore as SourceSnapshotRowStore,
      sourceRecordChecker,
    ),
    evidence: new SupabaseEvidenceItemRepository(
      evidenceStore as EvidenceItemRowStore,
      sourceSnapshotStore as SourceSnapshotRowStore,
      references,
      provenanceRunChecker,
    ),
    ingredients: new SupabaseIngredientRepository(
      ingredientStore,
      evidenceChecker,
      provenanceRunChecker,
    ),
    attributeProvenance: new SupabaseAttributeProvenanceRepository(
      attributeStore,
      attributeReferenceChecker,
    ),
    provenanceRuns: new SupabaseProvenanceRunRepository(
      provenanceRunStore,
      sourceSnapshotChecker,
      evidenceChecker,
    ),
    recipes: new SupabaseRecipeRepository(
      recipeStore,
      sourceSnapshotStore as SourceSnapshotRowStore,
      references,
      ingredientChecker,
      provenanceRunChecker,
    ),
  };
}
