import type { InputSnapshotRef } from "@etisk-mat/domain";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DuplicateEntityError, RepositoryError } from "../errors";
import type {
  AgentOutputRow,
  AgentStepRow,
  ProvenanceRunRow,
  ProvenanceRunRowStore,
  ProvenanceRunWrite,
} from "./provenanceRunRow";

const UNIQUE_VIOLATION = "23505";

interface AgentStepDbRow {
  id: string;
  provenance_run_id: string;
  step_type: string;
  status: string;
  started_at: string | null;
  completed_at: string | null;
  input: InputSnapshotRef | null;
  confidence: number | null;
  errors: string[];
  warnings: string[];
  notes: string | null;
  position: number;
}

interface AgentOutputDbRow {
  id: string;
  provenance_run_id: string;
  agent_step_id: string | null;
  position: number;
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

/**
 * Supabase-adapter for hele provenance-aggregatet.
 *
 * Skriving går via transaksjonelle RPC-funksjoner (`insert_provenance_run` /
 * `upsert_provenance_run`) – run + steps + outputs + join-rader lagres ATOMISK. Lesing
 * reassemblerer aggregatet fra tabellene (steps ordnet på position; output kobles til steg
 * via agent_step_id, run-nivå outputs har agent_step_id = null).
 */
export function createSupabaseProvenanceRunStore(client: SupabaseClient): ProvenanceRunRowStore {
  async function assemble(runRow: ProvenanceRunRow): Promise<ProvenanceRunWrite> {
    const id = runRow.id;

    const { data: srcData, error: srcError } = await client
      .from("provenance_run_sources")
      .select("source_snapshot_id")
      .eq("provenance_run_id", id);
    if (srcError) {
      throw new RepositoryError(
        `Supabase select (provenance_run_sources) feilet: ${srcError.message}`,
      );
    }
    const sourceIds = ((srcData as { source_snapshot_id: string }[] | null) ?? []).map(
      (r) => r.source_snapshot_id,
    );

    const { data: evData, error: evError } = await client
      .from("provenance_run_evidence")
      .select("evidence_id")
      .eq("provenance_run_id", id);
    if (evError) {
      throw new RepositoryError(
        `Supabase select (provenance_run_evidence) feilet: ${evError.message}`,
      );
    }
    const evidenceIds = ((evData as { evidence_id: string }[] | null) ?? []).map(
      (r) => r.evidence_id,
    );

    const { data: stepData, error: stepError } = await client
      .from("agent_steps")
      .select("*")
      .eq("provenance_run_id", id)
      .order("position");
    if (stepError) {
      throw new RepositoryError(`Supabase select (agent_steps) feilet: ${stepError.message}`);
    }

    const { data: outData, error: outError } = await client
      .from("agent_outputs")
      .select("*")
      .eq("provenance_run_id", id)
      .order("position");
    if (outError) {
      throw new RepositoryError(`Supabase select (agent_outputs) feilet: ${outError.message}`);
    }

    const stepOutputs = new Map<string, AgentOutputRow>();
    const runOutputs: AgentOutputRow[] = [];
    for (const out of (outData as AgentOutputDbRow[] | null) ?? []) {
      if (out.agent_step_id !== null) {
        stepOutputs.set(out.agent_step_id, toOutputRow(out));
      } else {
        runOutputs.push(toOutputRow(out));
      }
    }

    const steps: AgentStepRow[] = ((stepData as AgentStepDbRow[] | null) ?? []).map((step) => ({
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

    return { run: runRow, steps, runOutputs, sourceIds, evidenceIds };
  }

  return {
    async insert(data: ProvenanceRunWrite): Promise<void> {
      const { error } = await client.rpc("insert_provenance_run", {
        run: data.run,
        steps: data.steps,
        run_outputs: data.runOutputs,
        source_ids: data.sourceIds,
        evidence_ids: data.evidenceIds,
      });
      if (error) {
        if (error.code === UNIQUE_VIOLATION) {
          throw new DuplicateEntityError("ProvenanceRun", data.run.id);
        }
        throw new RepositoryError(`Supabase insert_provenance_run feilet: ${error.message}`);
      }
    },

    async upsert(data: ProvenanceRunWrite): Promise<void> {
      const { error } = await client.rpc("upsert_provenance_run", {
        run: data.run,
        steps: data.steps,
        run_outputs: data.runOutputs,
        source_ids: data.sourceIds,
        evidence_ids: data.evidenceIds,
      });
      if (error) {
        throw new RepositoryError(`Supabase upsert_provenance_run feilet: ${error.message}`);
      }
    },

    async selectById(id: string): Promise<ProvenanceRunWrite | null> {
      const { data, error } = await client
        .from("provenance_runs")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      const runRow = (data as ProvenanceRunRow | null) ?? null;
      return runRow === null ? null : assemble(runRow);
    },

    async selectAll(): Promise<ProvenanceRunWrite[]> {
      const { data, error } = await client.from("provenance_runs").select("*");
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      const runRows = (data as ProvenanceRunRow[] | null) ?? [];
      const result: ProvenanceRunWrite[] = [];
      for (const runRow of runRows) {
        result.push(await assemble(runRow));
      }
      return result;
    },

    async deleteById(id: string): Promise<boolean> {
      // Barn-tabeller slettes via ON DELETE CASCADE.
      const { data, error } = await client
        .from("provenance_runs")
        .delete()
        .eq("id", id)
        .select("id");
      if (error) {
        throw new RepositoryError(`Supabase delete feilet: ${error.message}`);
      }
      return ((data as unknown[] | null) ?? []).length > 0;
    },
  };
}
