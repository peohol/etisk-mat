import { validate } from "@etisk-mat/validation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { EntityNotFoundError, RepositoryError, RepositoryValidationError } from "../errors";
import {
  DEFAULT_PRODUCTION_POLICY,
  FIXTURE_POLICY,
  idMeetsPolicy,
  type ProductionRepositoryOptions,
  type ProductionRepositoryPolicy,
} from "../policy";
import type { Repository } from "../types";
import { fromScoreRow, ScoreRecord, toScoreRow, type ScoreRowStore } from "./scoreRow";
import { createSupabaseScoreStore } from "./scoreStore";
import {
  createSupabaseProvenanceRunReferenceChecker,
  type ProvenanceRunReferenceChecker,
} from "./provenanceRunReferenceChecker";

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/**
 * Repository for skårer, backet av `scores`. Jobber med `ScoreRecord` ({ id, score,
 * provenanceRunId? }) siden domenets `Score` ikke har egen id (se ADR 0017).
 *
 * Kontrakt:
 *  - `save`/`upsert` tar `unknown`, validerer mot `ScoreRecord` (Score-invariantene – value
 *    0–100, confidence 0–1 – håndheves av Zod).
 *  - UUID-policy på `id`, `score.subjectId` og (hvis satt) `provenanceRunId` før DB.
 *  - Hvis `provenanceRunId` er satt, sjekkes at kjøringen finnes.
 *  - Returnerer `ScoreRecord`, ikke rå DB-rad. Read-id-guard; `clear()` ikke støttet.
 *
 * `subjectId` FK-valideres ikke i denne fasen (polymorf) – kun UUID-format.
 */
export class SupabaseScoreRepository implements Repository<ScoreRecord> {
  private readonly store: ScoreRowStore;
  private readonly references: ProvenanceRunReferenceChecker;
  private readonly policy: ProductionRepositoryPolicy;
  private readonly name = "Score";

  constructor(
    store: ScoreRowStore,
    references: ProvenanceRunReferenceChecker,
    options: ProductionRepositoryOptions = DEFAULT_OPTIONS,
  ) {
    this.store = store;
    this.references = references;
    const base =
      options.context.environment === "production" ? DEFAULT_PRODUCTION_POLICY : FIXTURE_POLICY;
    this.policy = { ...base, ...(options.production ?? {}) };
  }

  static fromSupabaseClient(
    client: SupabaseClient,
    options: ProductionRepositoryOptions = DEFAULT_OPTIONS,
  ): SupabaseScoreRepository {
    return new SupabaseScoreRepository(
      createSupabaseScoreStore(client),
      createSupabaseProvenanceRunReferenceChecker(client),
      options,
    );
  }

  private assertIdPolicy(id: string, label: string): void {
    if (!idMeetsPolicy(id, this.policy)) {
      throw new RepositoryError(
        `${label} "${id}" tilfredsstiller ikke lagringspolicyen (produksjon krever UUID).`,
      );
    }
  }

  private validateAndCheck(input: unknown): ScoreRecord {
    const result = validate(ScoreRecord, input);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    const record = result.data;
    this.assertIdPolicy(record.id, "Id");
    this.assertIdPolicy(record.score.subjectId, "subjectId");
    if (record.provenanceRunId !== undefined) {
      this.assertIdPolicy(record.provenanceRunId, "provenanceRunId");
    }
    return record;
  }

  private async checkReferences(record: ScoreRecord): Promise<void> {
    if (
      record.provenanceRunId !== undefined &&
      !(await this.references.provenanceRunExists(record.provenanceRunId))
    ) {
      throw new RepositoryError(
        `ProvenanceRun "${record.provenanceRunId}" finnes ikke; skåren kan ikke lagres.`,
      );
    }
  }

  async save(input: unknown): Promise<ScoreRecord> {
    const record = this.validateAndCheck(input);
    await this.checkReferences(record);
    await this.store.insert(toScoreRow(record));
    return record;
  }

  async upsert(input: unknown): Promise<ScoreRecord> {
    const record = this.validateAndCheck(input);
    await this.checkReferences(record);
    await this.store.upsert(toScoreRow(record));
    return record;
  }

  async findById(id: string): Promise<ScoreRecord | null> {
    if (!idMeetsPolicy(id, this.policy)) {
      return null;
    }
    const row = await this.store.selectById(id);
    return row === null ? null : fromScoreRow(row);
  }

  async getById(id: string): Promise<ScoreRecord> {
    const found = await this.findById(id);
    if (found === null) {
      throw new EntityNotFoundError(this.name, id);
    }
    return found;
  }

  async list(): Promise<ScoreRecord[]> {
    const rows = await this.store.selectAll();
    return rows.map((row) => fromScoreRow(row));
  }

  async delete(id: string): Promise<void> {
    if (!idMeetsPolicy(id, this.policy)) {
      throw new EntityNotFoundError(this.name, id);
    }
    const deleted = await this.store.deleteById(id);
    if (!deleted) {
      throw new EntityNotFoundError(this.name, id);
    }
  }

  async clear(): Promise<void> {
    throw new RepositoryError("clear() er ikke støttet for SupabaseScoreRepository.");
  }
}
