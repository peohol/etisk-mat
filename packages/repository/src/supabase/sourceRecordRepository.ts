import { SourceRecord } from "@etisk-mat/domain";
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
  fromSourceRecordRow,
  toSourceRecordRow,
  type SourceRecordRowStore,
} from "./sourceRecordRow";
import { createSupabaseSourceRecordStore } from "./sourceRecordStore";

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/**
 * Repository for SourceRecord, ment å være Supabase-backet via `fromSupabaseClient`.
 *
 * Kontrakt:
 *  - `save`/`upsert` tar `unknown` og validerer mot SourceRecord-skjemaet (Zod) FØR lagring.
 *  - ID-policy håndheves (`idMeetsPolicy`): produksjon krever UUID; fixture-ID-er avvises.
 *  - Returnerer validerte domenetyper, aldri rå databaserader.
 *
 * Repository-logikken er testbar uten Supabase ved å injisere en `SourceRecordRowStore`.
 */
export class SupabaseSourceRecordRepository implements Repository<SourceRecord> {
  private readonly store: SourceRecordRowStore;
  private readonly policy: ProductionRepositoryPolicy;
  private readonly name = "SourceRecord";

  constructor(store: SourceRecordRowStore, options: ProductionRepositoryOptions = DEFAULT_OPTIONS) {
    this.store = store;
    const base =
      options.context.environment === "production" ? DEFAULT_PRODUCTION_POLICY : FIXTURE_POLICY;
    this.policy = { ...base, ...(options.production ?? {}) };
  }

  /** Bygger et repository som er backet av en server-side Supabase-klient. */
  static fromSupabaseClient(
    client: SupabaseClient,
    options: ProductionRepositoryOptions = DEFAULT_OPTIONS,
  ): SupabaseSourceRecordRepository {
    return new SupabaseSourceRecordRepository(createSupabaseSourceRecordStore(client), options);
  }

  private validateAndCheck(input: unknown): SourceRecord {
    const result = validate(SourceRecord, input);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    const record = result.data;
    if (!idMeetsPolicy(record.id, this.policy)) {
      throw new RepositoryError(
        `Id "${record.id}" tilfredsstiller ikke lagringspolicyen (produksjon krever UUID).`,
      );
    }
    return record;
  }

  async save(input: unknown): Promise<SourceRecord> {
    const record = this.validateAndCheck(input);
    await this.store.insert(toSourceRecordRow(record));
    return record;
  }

  async upsert(input: unknown): Promise<SourceRecord> {
    const record = this.validateAndCheck(input);
    await this.store.upsert(toSourceRecordRow(record));
    return record;
  }

  async findById(id: string): Promise<SourceRecord | null> {
    // Kortslutt id-er som ikke tilfredsstiller policyen (f.eks. ikke-UUID i produksjon),
    // slik at ugyldig input aldri treffer en `uuid`-kolonne i Postgres.
    if (!idMeetsPolicy(id, this.policy)) {
      return null;
    }
    const row = await this.store.selectById(id);
    return row === null ? null : fromSourceRecordRow(row);
  }

  async getById(id: string): Promise<SourceRecord> {
    const found = await this.findById(id);
    if (found === null) {
      throw new EntityNotFoundError(this.name, id);
    }
    return found;
  }

  async list(): Promise<SourceRecord[]> {
    const rows = await this.store.selectAll();
    return rows.map((row) => fromSourceRecordRow(row));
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
    // Bevisst ikke støttet: unngå utilsiktet massesletting i en delt database.
    throw new RepositoryError("clear() er ikke støttet for SupabaseSourceRecordRepository.");
  }
}
