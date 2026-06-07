import { AttributeProvenance } from "@etisk-mat/domain";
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
  fromAttributeProvenanceRow,
  toAttributeProvenanceRow,
  type AttributeProvenanceRowStore,
  type AttributeReferenceChecker,
} from "./attributeProvenanceRow";
import {
  createSupabaseAttributeProvenanceStore,
  createSupabaseAttributeReferenceChecker,
} from "./attributeProvenanceStore";

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/**
 * Repository for AttributeProvenance, backet av `attribute_provenance` (+ koblingstabellene
 * `attribute_provenance_evidence` / `attribute_provenance_sources`).
 *
 * Kontrakt:
 *  - `save`/`upsert` tar `unknown`, validerer mot Zod (inkl. "minst ett bevis eller én kilde").
 *  - UUID-policy på `id`, `subjectId`, hver `evidenceId`, hver `sourceId` og (hvis satt)
 *    `provenanceRunId` FØR DB.
 *  - Referansesjekk: hver `evidenceId` og hver `sourceId` (source_snapshots) må finnes, og hvis
 *    `provenanceRunId` er satt må kjøringen finnes – via en smal `AttributeReferenceChecker`.
 *  - Hele aggregatet (rad + koblinger) lagres ATOMISK via RPC. Returnerer domenetype.
 *  - Read-id-guard for find/get/delete; `clear()` ikke støttet.
 *
 * `subjectId` FK-valideres ikke i denne fasen (polymorf) – kun UUID-format.
 */
export class SupabaseAttributeProvenanceRepository implements Repository<AttributeProvenance> {
  private readonly store: AttributeProvenanceRowStore;
  private readonly references: AttributeReferenceChecker;
  private readonly policy: ProductionRepositoryPolicy;
  private readonly name = "AttributeProvenance";

  constructor(
    store: AttributeProvenanceRowStore,
    references: AttributeReferenceChecker,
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
  ): SupabaseAttributeProvenanceRepository {
    return new SupabaseAttributeProvenanceRepository(
      createSupabaseAttributeProvenanceStore(client),
      createSupabaseAttributeReferenceChecker(client),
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

  private validateAndCheck(input: unknown): AttributeProvenance {
    const result = validate(AttributeProvenance, input);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    const attr = result.data;
    this.assertIdPolicy(attr.id, "Id");
    this.assertIdPolicy(attr.subjectId, "subjectId");
    // evidence/source behandles som sett (duplikater har ingen domeneverdi) og lagres som uuid-er.
    const evidenceIds = [...new Set(attr.evidenceIds)];
    const sourceIds = [...new Set(attr.sourceIds)];
    for (const evidenceId of evidenceIds) {
      this.assertIdPolicy(evidenceId, "evidenceId");
    }
    for (const sourceId of sourceIds) {
      this.assertIdPolicy(sourceId, "sourceId");
    }
    if (attr.provenanceRunId !== undefined) {
      this.assertIdPolicy(attr.provenanceRunId, "provenanceRunId");
    }
    return { ...attr, evidenceIds, sourceIds };
  }

  private async checkReferences(attr: AttributeProvenance): Promise<void> {
    for (const evidenceId of attr.evidenceIds) {
      if (!(await this.references.evidenceExists(evidenceId))) {
        throw new RepositoryError(
          `EvidenceItem "${evidenceId}" finnes ikke; attributt-provenancen kan ikke lagres.`,
        );
      }
    }
    for (const sourceId of attr.sourceIds) {
      if (!(await this.references.sourceSnapshotExists(sourceId))) {
        throw new RepositoryError(
          `SourceSnapshot "${sourceId}" finnes ikke; attributt-provenancen kan ikke lagres.`,
        );
      }
    }
    if (
      attr.provenanceRunId !== undefined &&
      !(await this.references.provenanceRunExists(attr.provenanceRunId))
    ) {
      throw new RepositoryError(
        `ProvenanceRun "${attr.provenanceRunId}" finnes ikke; attributt-provenancen kan ikke lagres.`,
      );
    }
  }

  async save(input: unknown): Promise<AttributeProvenance> {
    const attr = this.validateAndCheck(input);
    await this.checkReferences(attr);
    await this.store.insert(toAttributeProvenanceRow(attr), attr.evidenceIds, attr.sourceIds);
    return attr;
  }

  async upsert(input: unknown): Promise<AttributeProvenance> {
    const attr = this.validateAndCheck(input);
    await this.checkReferences(attr);
    await this.store.upsert(toAttributeProvenanceRow(attr), attr.evidenceIds, attr.sourceIds);
    return attr;
  }

  async findById(id: string): Promise<AttributeProvenance | null> {
    if (!idMeetsPolicy(id, this.policy)) {
      return null;
    }
    const stored = await this.store.selectById(id);
    return stored === null
      ? null
      : fromAttributeProvenanceRow(stored.row, stored.evidenceIds, stored.sourceIds);
  }

  async getById(id: string): Promise<AttributeProvenance> {
    const found = await this.findById(id);
    if (found === null) {
      throw new EntityNotFoundError(this.name, id);
    }
    return found;
  }

  async list(): Promise<AttributeProvenance[]> {
    const stored = await this.store.selectAll();
    return stored.map((entry) =>
      fromAttributeProvenanceRow(entry.row, entry.evidenceIds, entry.sourceIds),
    );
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
    throw new RepositoryError(
      "clear() er ikke støttet for SupabaseAttributeProvenanceRepository.",
    );
  }
}
