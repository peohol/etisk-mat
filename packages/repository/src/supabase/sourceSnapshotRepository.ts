import { SourceMetadata } from "@etisk-mat/domain";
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
import {
  fromSourceSnapshotRow,
  toSourceSnapshotRow,
  type SourceSnapshotRowStore,
} from "./sourceSnapshotRow";
import { createSupabaseSourceSnapshotStore } from "./sourceSnapshotStore";
import {
  createSupabaseSourceRecordReferenceChecker,
  type SourceRecordReferenceChecker,
} from "./referenceChecker";

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/**
 * Repository for kilde-snapshots (SourceMetadata), backet av `source_snapshots`.
 * Validerer mot Zod, håndhever UUID-policy, og returnerer domenetyper. Hvis `sourceRecordId`
 * er satt, pre-sjekkes at kilderegister-posten finnes (eksistens, ikke approval – approval hører
 * til EvidenceItem-/Recipe-flyten).
 */
export class SupabaseSourceSnapshotRepository implements Repository<SourceMetadata> {
  private readonly store: SourceSnapshotRowStore;
  private readonly sourceRecords: SourceRecordReferenceChecker;
  private readonly policy: ProductionRepositoryPolicy;
  private readonly name = "SourceSnapshot";

  constructor(
    store: SourceSnapshotRowStore,
    sourceRecords: SourceRecordReferenceChecker,
    options: ProductionRepositoryOptions = DEFAULT_OPTIONS,
  ) {
    this.store = store;
    this.sourceRecords = sourceRecords;
    const base =
      options.context.environment === "production" ? DEFAULT_PRODUCTION_POLICY : FIXTURE_POLICY;
    this.policy = { ...base, ...(options.production ?? {}) };
  }

  static fromSupabaseClient(
    client: SupabaseClient,
    options: ProductionRepositoryOptions = DEFAULT_OPTIONS,
  ): SupabaseSourceSnapshotRepository {
    return new SupabaseSourceSnapshotRepository(
      createSupabaseSourceSnapshotStore(client),
      createSupabaseSourceRecordReferenceChecker(client),
      options,
    );
  }

  private validateAndCheck(input: unknown): SourceMetadata {
    const result = validate(SourceMetadata, input);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    const meta = result.data;
    if (!idMeetsPolicy(meta.id, this.policy)) {
      throw new RepositoryError(
        `Id "${meta.id}" tilfredsstiller ikke lagringspolicyen (produksjon krever UUID).`,
      );
    }
    // sourceRecordId lagres som source_record_id (uuid) når satt. Sjekk format/policy før DB
    // (ingen eksistens-/approved-sjekk her – det hører til EvidenceItem-flyten).
    if (meta.sourceRecordId !== undefined && !idMeetsPolicy(meta.sourceRecordId, this.policy)) {
      throw new RepositoryError(
        `sourceRecordId "${meta.sourceRecordId}" tilfredsstiller ikke lagringspolicyen (produksjon krever UUID).`,
      );
    }
    return meta;
  }

  private async checkReferences(meta: SourceMetadata): Promise<void> {
    if (
      meta.sourceRecordId !== undefined &&
      !(await this.sourceRecords.sourceRecordExists(meta.sourceRecordId))
    ) {
      throw new RepositoryError(
        `Kilde-record "${meta.sourceRecordId}" finnes ikke; snapshotet kan ikke lagres.`,
      );
    }
  }

  async save(input: unknown): Promise<SourceMetadata> {
    const meta = this.validateAndCheck(input);
    await this.checkReferences(meta);
    await this.store.insert(toSourceSnapshotRow(meta));
    return meta;
  }

  async upsert(input: unknown): Promise<SourceMetadata> {
    const meta = this.validateAndCheck(input);
    await this.checkReferences(meta);
    await this.store.upsert(toSourceSnapshotRow(meta));
    return meta;
  }

  async findById(id: string): Promise<SourceMetadata | null> {
    if (!idMeetsPolicy(id, this.policy)) {
      return null;
    }
    const row = await this.store.selectById(id);
    return row === null ? null : fromSourceSnapshotRow(row);
  }

  async getById(id: string): Promise<SourceMetadata> {
    const found = await this.findById(id);
    if (found === null) {
      throw new EntityNotFoundError(this.name, id);
    }
    return found;
  }

  async list(): Promise<SourceMetadata[]> {
    const rows = await this.store.selectAll();
    return rows.map((row) => fromSourceSnapshotRow(row));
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
    throw new RepositoryError("clear() er ikke støttet for SupabaseSourceSnapshotRepository.");
  }
}
