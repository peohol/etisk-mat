import { z } from "zod";
import { Id, Score, type ScoreExplanation } from "@etisk-mat/domain";

/**
 * Persisteringsinnpakning for en Score. Domenets `Score` har foreløpig ingen `id`, og
 * provenance-koblingen hører til lagringen – ikke domenemodellen. Se ADR 0017.
 */
export const ScoreRecord = z.object({
  id: Id,
  score: Score,
  /** Valgfri kobling til kjøringen som produserte skåren. */
  provenanceRunId: Id.optional(),
});
export type ScoreRecord = z.infer<typeof ScoreRecord>;

/** Rad i `scores`-tabellen (snake_case). `created_at` er DB-styrt og ikke en del av domenet. */
export interface ScoreRow {
  id: string;
  subject_type: string;
  subject_id: string;
  dimension: string;
  basis: string;
  value: number;
  confidence: number;
  formula_version: string;
  data_version: string | null;
  computed_at: string;
  explanation: ScoreExplanation;
  is_example_data: boolean;
  provenance_run_id: string | null;
}

/** Lagringsuavhengig port for `scores`. */
export interface ScoreRowStore {
  insert(row: ScoreRow): Promise<void>;
  upsert(row: ScoreRow): Promise<void>;
  selectById(id: string): Promise<ScoreRow | null>;
  selectAll(): Promise<ScoreRow[]>;
  deleteById(id: string): Promise<boolean>;
}

/** Liten referansesjekk-port for Score (kan utvides senere). */
export interface ScoreReferenceChecker {
  provenanceRunExists(id: string): Promise<boolean>;
}

/** Mapper en ScoreRecord til en databaserad. */
export function toScoreRow(record: ScoreRecord): ScoreRow {
  const { score } = record;
  return {
    id: record.id,
    subject_type: score.subjectType,
    subject_id: score.subjectId,
    dimension: score.dimension,
    basis: score.basis,
    value: score.value,
    confidence: score.confidence,
    formula_version: score.formulaVersion,
    data_version: score.dataVersion ?? null,
    computed_at: score.computedAt,
    explanation: score.explanation,
    is_example_data: score.isExampleData,
    provenance_run_id: record.provenanceRunId ?? null,
  };
}

/** Mapper en databaserad tilbake til en validert ScoreRecord (Score valideres via Zod). */
export function fromScoreRow(row: ScoreRow): ScoreRecord {
  const score = Score.parse({
    subjectType: row.subject_type,
    subjectId: row.subject_id,
    dimension: row.dimension,
    basis: row.basis,
    value: row.value,
    confidence: row.confidence,
    formulaVersion: row.formula_version,
    dataVersion: row.data_version ?? undefined,
    computedAt: row.computed_at,
    explanation: row.explanation,
    isExampleData: row.is_example_data,
  });
  return {
    id: row.id,
    score,
    provenanceRunId: row.provenance_run_id ?? undefined,
  };
}
