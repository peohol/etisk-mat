import { EvidenceItem, type SourceMetadata } from "@etisk-mat/domain";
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
  fromEvidenceItemRow,
  toEvidenceItemRow,
  type EvidenceItemQuery,
  type EvidenceItemRow,
  type EvidenceItemRowStore,
} from "./evidenceItemRow";
import { createSupabaseEvidenceItemStore } from "./evidenceItemStore";
import { fromSourceSnapshotRow, type SourceSnapshotRowStore } from "./sourceSnapshotRow";
import { createSupabaseSourceSnapshotStore } from "./sourceSnapshotStore";
import { createSupabaseSourceRecordStore } from "./sourceRecordStore";
import { createReferenceChecker, type ReferenceChecker } from "./referenceChecker";
import {
  createSupabaseProvenanceRunReferenceChecker,
  type ProvenanceRunReferenceChecker,
} from "./provenanceRunReferenceChecker";

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/**
 * Repository for EvidenceItem, backet av `evidence_items`.
 *
 * Kontrakt:
 *  - `save`/`upsert` tar `unknown` og validerer mot EvidenceItem-skjemaet (Zod) først.
 *  - ID-policy håndheves (`idMeetsPolicy`).
 *  - Referansesjekk før lagring: hvis `source.sourceRecordId` er satt må den peke på en
 *    `approved` SourceRecord, og `source.id` (source_snapshot_id) må finnes.
 *  - Returnerer validerte domenetyper; kilden gjenoppbygges fra `source_snapshots` ved lesing.
 */
export class SupabaseEvidenceItemRepository implements Repository<EvidenceItem> {
  private readonly store: EvidenceItemRowStore;
  private readonly snapshots: SourceSnapshotRowStore;
  private readonly references: ReferenceChecker;
  private readonly provenanceRuns: ProvenanceRunReferenceChecker;
  private readonly policy: ProductionRepositoryPolicy;
  private readonly name = "EvidenceItem";

  constructor(
    store: EvidenceItemRowStore,
    snapshots: SourceSnapshotRowStore,
    references: ReferenceChecker,
    provenanceRuns: ProvenanceRunReferenceChecker,
    options: ProductionRepositoryOptions = DEFAULT_OPTIONS,
  ) {
    this.store = store;
    this.snapshots = snapshots;
    this.references = references;
    this.provenanceRuns = provenanceRuns;
    const base =
      options.context.environment === "production" ? DEFAULT_PRODUCTION_POLICY : FIXTURE_POLICY;
    this.policy = { ...base, ...(options.production ?? {}) };
  }

  static fromSupabaseClient(
    client: SupabaseClient,
    options: ProductionRepositoryOptions = DEFAULT_OPTIONS,
  ): SupabaseEvidenceItemRepository {
    const snapshots = createSupabaseSourceSnapshotStore(client);
    const references = createReferenceChecker({
      sourceRecords: createSupabaseSourceRecordStore(client),
      sourceSnapshots: snapshots,
    });
    return new SupabaseEvidenceItemRepository(
      createSupabaseEvidenceItemStore(client),
      snapshots,
      references,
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

  private validateAndCheck(input: unknown): EvidenceItem {
    const result = validate(EvidenceItem, input);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    const evidence = result.data;
    this.assertIdPolicy(evidence.id, "Id");
    // source.id brukes som source_snapshot_id mot en uuid-kolonne.
    this.assertIdPolicy(evidence.source.id, "source.id");
    // subjectId lagres som subject_id (uuid) når satt – polymorf, kun format/policy sjekkes.
    if (evidence.subjectId !== undefined) {
      this.assertIdPolicy(evidence.subjectId, "subjectId");
    }
    if (evidence.provenanceRunId !== undefined) {
      this.assertIdPolicy(evidence.provenanceRunId, "provenanceRunId");
    }
    return evidence;
  }

  private async checkReferences(evidence: EvidenceItem): Promise<void> {
    // Valider mot det LAGREDE snapshotet, ikke det innebygde source-objektet: kun
    // source_snapshot_id persisteres, og kilden rekonstrueres fra source_snapshots ved
    // lesing. Å stole på embedded source ville latt en kaller omgå approved-policyen.
    const snapshotRow = await this.snapshots.selectById(evidence.source.id);
    if (snapshotRow === null) {
      throw new RepositoryError(
        `Source-snapshot "${evidence.source.id}" finnes ikke; lagre snapshotet før beviset.`,
      );
    }
    const sourceRecordId = snapshotRow.source_record_id;
    if (
      sourceRecordId !== null &&
      !(await this.references.sourceRecordIsApproved(sourceRecordId))
    ) {
      throw new RepositoryError(
        `Kilde-record "${sourceRecordId}" (fra lagret snapshot) er ikke 'approved'; EvidenceItem kan ikke lagres.`,
      );
    }
    if (
      evidence.provenanceRunId !== undefined &&
      !(await this.provenanceRuns.provenanceRunExists(evidence.provenanceRunId))
    ) {
      throw new RepositoryError(
        `ProvenanceRun "${evidence.provenanceRunId}" finnes ikke; EvidenceItem kan ikke lagres.`,
      );
    }
  }

  private async resolveSource(snapshotId: string): Promise<SourceMetadata> {
    const row = await this.snapshots.selectById(snapshotId);
    if (row === null) {
      throw new RepositoryError(
        `Fant ikke source_snapshot "${snapshotId}" referert av et EvidenceItem.`,
      );
    }
    return fromSourceSnapshotRow(row);
  }

  async save(input: unknown): Promise<EvidenceItem> {
    const evidence = this.validateAndCheck(input);
    await this.checkReferences(evidence);
    await this.store.insert(toEvidenceItemRow(evidence));
    return evidence;
  }

  async upsert(input: unknown): Promise<EvidenceItem> {
    const evidence = this.validateAndCheck(input);
    await this.checkReferences(evidence);
    await this.store.upsert(toEvidenceItemRow(evidence));
    return evidence;
  }

  async findById(id: string): Promise<EvidenceItem | null> {
    if (!idMeetsPolicy(id, this.policy)) {
      return null;
    }
    const row = await this.store.selectById(id);
    if (row === null) {
      return null;
    }
    const source = await this.resolveSource(row.source_snapshot_id);
    return fromEvidenceItemRow(row, source);
  }

  async getById(id: string): Promise<EvidenceItem> {
    const found = await this.findById(id);
    if (found === null) {
      throw new EntityNotFoundError(this.name, id);
    }
    return found;
  }

  async list(): Promise<EvidenceItem[]> {
    return this.toDomainRows(await this.store.selectAll());
  }

  /** Filtrert lesing (f.eks. alle bevis for én ingrediens) uten å hente hele tabellen. */
  async listWhere(query: EvidenceItemQuery): Promise<EvidenceItem[]> {
    return this.toDomainRows(await this.store.selectWhere(query));
  }

  /** Gjenoppbygger kilden per rad; hver snapshot slås opp bare én gang per kall. */
  private async toDomainRows(rows: EvidenceItemRow[]): Promise<EvidenceItem[]> {
    const sources = new Map<string, Promise<SourceMetadata>>();
    const items: EvidenceItem[] = [];
    for (const row of rows) {
      let source = sources.get(row.source_snapshot_id);
      if (!source) {
        source = this.resolveSource(row.source_snapshot_id);
        sources.set(row.source_snapshot_id, source);
      }
      items.push(fromEvidenceItemRow(row, await source));
    }
    return items;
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
    throw new RepositoryError("clear() er ikke støttet for SupabaseEvidenceItemRepository.");
  }
}
