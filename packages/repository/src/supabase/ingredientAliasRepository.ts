import { IngredientAlias } from "@etisk-mat/domain";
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
  fromIngredientAliasRow,
  toIngredientAliasRow,
  type IngredientAliasRow,
  type IngredientAliasRowStore,
} from "./ingredientAliasRow";
import { createSupabaseIngredientAliasStore } from "./ingredientAliasStore";
import { fromSourceSnapshotRow, type SourceSnapshotRowStore } from "./sourceSnapshotRow";
import { createSupabaseSourceSnapshotStore } from "./sourceSnapshotStore";

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/**
 * Repository for IngredientAlias, backet av `ingredient_aliases`.
 *
 * Kontrakt: `save`/`upsert` tar `unknown`, validerer mot Zod, og håndhever UUID-policy på
 * `id`, `ingredientId` og (hvis satt) `source.id` før DB. Hvis `source` er satt, pre-sjekkes det
 * at snapshotet finnes (via samme snapshots-port som lesingen bruker). Valgfri `source`
 * normaliseres til `source_snapshot_id` og rekonstrueres fra `source_snapshots` ved lesing.
 */
export class SupabaseIngredientAliasRepository implements Repository<IngredientAlias> {
  private readonly store: IngredientAliasRowStore;
  private readonly snapshots: SourceSnapshotRowStore;
  private readonly policy: ProductionRepositoryPolicy;
  private readonly name = "IngredientAlias";

  constructor(
    store: IngredientAliasRowStore,
    snapshots: SourceSnapshotRowStore,
    options: ProductionRepositoryOptions = DEFAULT_OPTIONS,
  ) {
    this.store = store;
    this.snapshots = snapshots;
    const base =
      options.context.environment === "production" ? DEFAULT_PRODUCTION_POLICY : FIXTURE_POLICY;
    this.policy = { ...base, ...(options.production ?? {}) };
  }

  static fromSupabaseClient(
    client: SupabaseClient,
    options: ProductionRepositoryOptions = DEFAULT_OPTIONS,
  ): SupabaseIngredientAliasRepository {
    return new SupabaseIngredientAliasRepository(
      createSupabaseIngredientAliasStore(client),
      createSupabaseSourceSnapshotStore(client),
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

  private validateAndCheck(input: unknown): IngredientAlias {
    const result = validate(IngredientAlias, input);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    const alias = result.data;
    this.assertIdPolicy(alias.id, "Id");
    this.assertIdPolicy(alias.ingredientId, "ingredientId");
    // source.id lagres som source_snapshot_id (uuid) når en kilde er satt.
    if (alias.source !== undefined) {
      this.assertIdPolicy(alias.source.id, "source.id");
    }
    return alias;
  }

  private async toDomain(row: IngredientAliasRow): Promise<IngredientAlias> {
    if (row.source_snapshot_id === null) {
      return fromIngredientAliasRow(row);
    }
    const snapshotRow = await this.snapshots.selectById(row.source_snapshot_id);
    if (snapshotRow === null) {
      throw new RepositoryError(
        `Fant ikke source_snapshot "${row.source_snapshot_id}" referert av et IngredientAlias.`,
      );
    }
    return fromIngredientAliasRow(row, fromSourceSnapshotRow(snapshotRow));
  }

  private async checkReferences(alias: IngredientAlias): Promise<void> {
    // Gjenbruker snapshots-porten (samme som lesing bruker) for en deterministisk pre-sjekk.
    if (alias.source !== undefined && (await this.snapshots.selectById(alias.source.id)) === null) {
      throw new RepositoryError(
        `Source-snapshot "${alias.source.id}" finnes ikke; aliaset kan ikke lagres.`,
      );
    }
  }

  async save(input: unknown): Promise<IngredientAlias> {
    const alias = this.validateAndCheck(input);
    await this.checkReferences(alias);
    await this.store.insert(toIngredientAliasRow(alias));
    return alias;
  }

  async upsert(input: unknown): Promise<IngredientAlias> {
    const alias = this.validateAndCheck(input);
    await this.checkReferences(alias);
    await this.store.upsert(toIngredientAliasRow(alias));
    return alias;
  }

  async findById(id: string): Promise<IngredientAlias | null> {
    if (!idMeetsPolicy(id, this.policy)) {
      return null;
    }
    const row = await this.store.selectById(id);
    return row === null ? null : this.toDomain(row);
  }

  async getById(id: string): Promise<IngredientAlias> {
    const found = await this.findById(id);
    if (found === null) {
      throw new EntityNotFoundError(this.name, id);
    }
    return found;
  }

  async list(): Promise<IngredientAlias[]> {
    const rows = await this.store.selectAll();
    const aliases: IngredientAlias[] = [];
    for (const row of rows) {
      aliases.push(await this.toDomain(row));
    }
    return aliases;
  }

  /** Lister alias for én ingrediens. */
  async listByIngredient(ingredientId: string): Promise<IngredientAlias[]> {
    // Kortslutt id-er som ikke tilfredsstiller policyen (ikke-UUID mot uuid-kolonne i prod).
    if (!idMeetsPolicy(ingredientId, this.policy)) {
      return [];
    }
    const rows = await this.store.selectByIngredientId(ingredientId);
    const aliases: IngredientAlias[] = [];
    for (const row of rows) {
      aliases.push(await this.toDomain(row));
    }
    return aliases;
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
    throw new RepositoryError("clear() er ikke støttet for SupabaseIngredientAliasRepository.");
  }
}
