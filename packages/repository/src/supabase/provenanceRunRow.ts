import {
  AgentOutput,
  AgentStep,
  ProvenanceRun,
  type InputSnapshotRef,
  type ModelRef,
  type PromptVersionRef,
} from "@etisk-mat/domain";

/** Skalar-rad i `provenance_runs` (snake_case). jsonb-feltene holder domeneobjektene som de er. */
export interface ProvenanceRunRow {
  id: string;
  run_type: string;
  status: string;
  created_by: string;
  started_at: string;
  completed_at: string | null;
  prompt_version: PromptVersionRef | null;
  model_ref: ModelRef | null;
  input_hash: string | null;
  output_hash: string | null;
  input_snapshot: InputSnapshotRef | null;
  confidence: number | null;
  errors: string[];
  warnings: string[];
  notes: string | null;
}

/** Rad i `agent_outputs` (uten run/step-kobling og position – styres av lagringen). */
export interface AgentOutputRow {
  schema_name: string;
  schema_version: string;
  validated: boolean;
  validation_errors: string[];
  output_hash: string | null;
  stored_entity_ids: string[];
}

/** Rad i `agent_steps` (med valgfri nested output). */
export interface AgentStepRow {
  id: string;
  step_type: string;
  status: string;
  started_at: string | null;
  completed_at: string | null;
  input: InputSnapshotRef | null;
  confidence: number | null;
  errors: string[];
  warnings: string[];
  notes: string | null;
  output: AgentOutputRow | null;
}

/** Hele aggregatet slik det skrives/leses (run + barn). */
export interface ProvenanceRunWrite {
  run: ProvenanceRunRow;
  steps: AgentStepRow[];
  runOutputs: AgentOutputRow[];
  sourceIds: string[];
  evidenceIds: string[];
}

/** Lagringsuavhengig port for hele provenance-aggregatet. */
export interface ProvenanceRunRowStore {
  insert(data: ProvenanceRunWrite): Promise<void>;
  upsert(data: ProvenanceRunWrite): Promise<void>;
  selectById(id: string): Promise<ProvenanceRunWrite | null>;
  selectAll(): Promise<ProvenanceRunWrite[]>;
  deleteById(id: string): Promise<boolean>;
}

export function toAgentOutputRow(output: AgentOutput): AgentOutputRow {
  return {
    schema_name: output.schemaName,
    schema_version: output.schemaVersion,
    validated: output.validated,
    validation_errors: output.validationErrors,
    output_hash: output.outputHash ?? null,
    stored_entity_ids: output.storedEntityIds,
  };
}

export function fromAgentOutputRow(row: AgentOutputRow): AgentOutput {
  return AgentOutput.parse({
    schemaName: row.schema_name,
    schemaVersion: row.schema_version,
    validated: row.validated,
    validationErrors: row.validation_errors,
    outputHash: row.output_hash ?? undefined,
    storedEntityIds: row.stored_entity_ids,
  });
}

export function toAgentStepRow(step: AgentStep): AgentStepRow {
  return {
    id: step.id,
    step_type: step.stepType,
    status: step.status,
    started_at: step.startedAt ?? null,
    completed_at: step.completedAt ?? null,
    input: step.input ?? null,
    confidence: step.confidence ?? null,
    errors: step.errors,
    warnings: step.warnings,
    notes: step.notes ?? null,
    output: step.output ? toAgentOutputRow(step.output) : null,
  };
}

export function fromAgentStepRow(row: AgentStepRow): AgentStep {
  return AgentStep.parse({
    id: row.id,
    stepType: row.step_type,
    status: row.status,
    startedAt: row.started_at ?? undefined,
    completedAt: row.completed_at ?? undefined,
    input: row.input ?? undefined,
    output: row.output ? fromAgentOutputRow(row.output) : undefined,
    confidence: row.confidence ?? undefined,
    errors: row.errors,
    warnings: row.warnings,
    notes: row.notes ?? undefined,
  });
}

/** Mapper en validert ProvenanceRun til skalar-raden (uten barn). */
export function toProvenanceRunRow(run: ProvenanceRun): ProvenanceRunRow {
  return {
    id: run.id,
    run_type: run.runType,
    status: run.status,
    created_by: run.createdBy,
    started_at: run.startedAt,
    completed_at: run.completedAt ?? null,
    prompt_version: run.promptVersion ?? null,
    model_ref: run.modelRef ?? null,
    input_hash: run.inputHash ?? null,
    output_hash: run.outputHash ?? null,
    input_snapshot: run.inputSnapshot ?? null,
    confidence: run.confidence ?? null,
    errors: run.errors,
    warnings: run.warnings,
    notes: run.notes ?? null,
  };
}

/** Assemblerer hele aggregatet for lagring. */
export function toProvenanceRunWrite(run: ProvenanceRun): ProvenanceRunWrite {
  return {
    run: toProvenanceRunRow(run),
    steps: run.steps.map(toAgentStepRow),
    runOutputs: run.outputs.map(toAgentOutputRow),
    sourceIds: run.sourceIds,
    evidenceIds: run.evidenceIds,
  };
}

/** Rekonstruerer (og validerer) en ProvenanceRun fra aggregatet. */
export function fromProvenanceRunRow(data: ProvenanceRunWrite): ProvenanceRun {
  return ProvenanceRun.parse({
    id: data.run.id,
    runType: data.run.run_type,
    status: data.run.status,
    createdBy: data.run.created_by,
    startedAt: data.run.started_at,
    completedAt: data.run.completed_at ?? undefined,
    promptVersion: data.run.prompt_version ?? undefined,
    modelRef: data.run.model_ref ?? undefined,
    inputHash: data.run.input_hash ?? undefined,
    outputHash: data.run.output_hash ?? undefined,
    inputSnapshot: data.run.input_snapshot ?? undefined,
    steps: data.steps.map(fromAgentStepRow),
    outputs: data.runOutputs.map(fromAgentOutputRow),
    sourceIds: data.sourceIds,
    evidenceIds: data.evidenceIds,
    confidence: data.run.confidence ?? undefined,
    errors: data.run.errors,
    warnings: data.run.warnings,
    notes: data.run.notes ?? undefined,
  });
}
