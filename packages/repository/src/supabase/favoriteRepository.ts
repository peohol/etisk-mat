import { Favorite } from "@etisk-mat/domain";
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
import { fromFavoriteRow, toFavoriteRow, type FavoriteRowStore } from "./favoriteRow";
import { createSupabaseFavoriteStore } from "./favoriteStore";

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/**
 * Repository for favoritter, backet av `favorites`. Validerer mot `Favorite` (Zod) før lagring og
 * UUID-policy på id/userId/subjectId. Én favoritt per (bruker, type, subjekt) håndheves av DB-en;
 * `save` kaster DuplicateEntityError ved gjentakelse. Auth-håndheving (bruker kan kun skrive egne
 * favoritter) hører til RLS når Supabase Auth kobles på (ADR 0046).
 */
export class SupabaseFavoriteRepository implements Repository<Favorite> {
  private readonly store: FavoriteRowStore;
  private readonly policy: ProductionRepositoryPolicy;
  private readonly name = "Favorite";

  constructor(store: FavoriteRowStore, options: ProductionRepositoryOptions = DEFAULT_OPTIONS) {
    this.store = store;
    const base =
      options.context.environment === "production" ? DEFAULT_PRODUCTION_POLICY : FIXTURE_POLICY;
    this.policy = { ...base, ...(options.production ?? {}) };
  }

  static fromSupabaseClient(
    client: SupabaseClient,
    options: ProductionRepositoryOptions = DEFAULT_OPTIONS,
  ): SupabaseFavoriteRepository {
    return new SupabaseFavoriteRepository(createSupabaseFavoriteStore(client), options);
  }

  private assertIdPolicy(id: string, label: string): void {
    if (!idMeetsPolicy(id, this.policy)) {
      throw new RepositoryError(
        `${label} "${id}" tilfredsstiller ikke lagringspolicyen (produksjon krever UUID).`,
      );
    }
  }

  private validateAndCheck(input: unknown): Favorite {
    const result = validate(Favorite, input);
    if (!result.ok) throw new RepositoryValidationError(this.name, result.issues);
    const favorite = result.data;
    this.assertIdPolicy(favorite.id, "Id");
    this.assertIdPolicy(favorite.userId, "userId");
    this.assertIdPolicy(favorite.subjectId, "subjectId");
    return favorite;
  }

  async save(input: unknown): Promise<Favorite> {
    const favorite = this.validateAndCheck(input);
    await this.store.insert(toFavoriteRow(favorite));
    return favorite;
  }

  /** Favoritter er udelelige (markert/ikke markert); upsert = save (insert, kaster ved duplikat). */
  async upsert(input: unknown): Promise<Favorite> {
    return this.save(input);
  }

  async findById(id: string): Promise<Favorite | null> {
    if (!idMeetsPolicy(id, this.policy)) return null;
    const row = await this.store.selectById(id);
    return row === null ? null : fromFavoriteRow(row);
  }

  async getById(id: string): Promise<Favorite> {
    const found = await this.findById(id);
    if (found === null) throw new EntityNotFoundError(this.name, id);
    return found;
  }

  async list(): Promise<Favorite[]> {
    const rows = await this.store.selectAll();
    return rows.map((row) => fromFavoriteRow(row));
  }

  /** Alle favoritter for én bruker. */
  async listForUser(userId: string): Promise<Favorite[]> {
    const rows = await this.store.selectByUser(userId);
    return rows.map((row) => fromFavoriteRow(row));
  }

  async delete(id: string): Promise<void> {
    if (!idMeetsPolicy(id, this.policy)) throw new EntityNotFoundError(this.name, id);
    const deleted = await this.store.deleteById(id);
    if (!deleted) throw new EntityNotFoundError(this.name, id);
  }

  async clear(): Promise<void> {
    throw new RepositoryError("clear() er ikke støttet for SupabaseFavoriteRepository.");
  }
}
