import {
  UserRating,
  type RecipeRatingStats,
  aggregateUserRatings,
  userRatingStats,
} from "@etisk-mat/domain";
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
  fromUserRatingRow,
  toUserRatingRow,
  type UserRatingRowStore,
} from "./userRatingRow";
import { createSupabaseUserRatingStore } from "./userRatingStore";

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/**
 * Repository for brukervurderinger, backet av `user_ratings`.
 *
 * Kontrakt (ADR 0043):
 *  - `save`/`upsert` tar `unknown` og validerer mot `UserRating` (stars 1–5 håndheves av Zod).
 *  - UUID-policy på `id`, `recipeId` og `userId` før DB.
 *  - `upsert` betyr «avgi/erstatt en stemme»: én vurdering per (bruker, oppskrift) – ny ERSTATTER
 *    gammel (DB-upsert på (user_id, recipe_id)). `save` (insert) brukes for seed/ny rad.
 *  - `userId` FK-valideres ikke i denne fasen (polymorf mot fremtidig auth) – kun UUID-format.
 *
 * Auth-håndhevingen («kun innloggede kan vurdere; bruker kan kun skrive sin egen stemme») hører til
 * RLS/auth-laget når Supabase Auth kobles på – se ADR 0043.
 */
export class SupabaseUserRatingRepository implements Repository<UserRating> {
  private readonly store: UserRatingRowStore;
  private readonly policy: ProductionRepositoryPolicy;
  private readonly name = "UserRating";

  constructor(store: UserRatingRowStore, options: ProductionRepositoryOptions = DEFAULT_OPTIONS) {
    this.store = store;
    const base =
      options.context.environment === "production" ? DEFAULT_PRODUCTION_POLICY : FIXTURE_POLICY;
    this.policy = { ...base, ...(options.production ?? {}) };
  }

  static fromSupabaseClient(
    client: SupabaseClient,
    options: ProductionRepositoryOptions = DEFAULT_OPTIONS,
  ): SupabaseUserRatingRepository {
    return new SupabaseUserRatingRepository(createSupabaseUserRatingStore(client), options);
  }

  private assertIdPolicy(id: string, label: string): void {
    if (!idMeetsPolicy(id, this.policy)) {
      throw new RepositoryError(
        `${label} "${id}" tilfredsstiller ikke lagringspolicyen (produksjon krever UUID).`,
      );
    }
  }

  private validateAndCheck(input: unknown): UserRating {
    const result = validate(UserRating, input);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    const rating = result.data;
    this.assertIdPolicy(rating.id, "Id");
    this.assertIdPolicy(rating.recipeId, "recipeId");
    this.assertIdPolicy(rating.userId, "userId");
    return rating;
  }

  async save(input: unknown): Promise<UserRating> {
    const rating = this.validateAndCheck(input);
    await this.store.insert(toUserRatingRow(rating));
    return rating;
  }

  /** Avgi/erstatt en brukers stemme på en oppskrift (én per (bruker, oppskrift)). */
  async upsert(input: unknown): Promise<UserRating> {
    const rating = this.validateAndCheck(input);
    await this.store.upsertByUserRecipe(toUserRatingRow(rating));
    return rating;
  }

  async findById(id: string): Promise<UserRating | null> {
    if (!idMeetsPolicy(id, this.policy)) {
      return null;
    }
    const row = await this.store.selectById(id);
    return row === null ? null : fromUserRatingRow(row);
  }

  async getById(id: string): Promise<UserRating> {
    const found = await this.findById(id);
    if (found === null) {
      throw new EntityNotFoundError(this.name, id);
    }
    return found;
  }

  async list(): Promise<UserRating[]> {
    const rows = await this.store.selectAll();
    return rows.map((row) => fromUserRatingRow(row));
  }

  /** Alle vurderinger for én oppskrift (for aggregering til brukerstatistikk). */
  async listForRecipe(recipeId: string): Promise<UserRating[]> {
    const rows = await this.store.selectByRecipe(recipeId);
    return rows.map((row) => fromUserRatingRow(row));
  }

  /** Alle vurderinger for flere oppskrifter i ett kall (for kort-aggregater i lister). */
  async listForRecipes(recipeIds: string[]): Promise<UserRating[]> {
    const rows = await this.store.selectByRecipes(recipeIds);
    return rows.map((row) => fromUserRatingRow(row));
  }

  /** Alle vurderinger avgitt av én bruker (for «Mine brukervurderinger»). */
  async listForUser(userId: string): Promise<UserRating[]> {
    const rows = await this.store.selectByUser(userId);
    return rows.map((row) => fromUserRatingRow(row));
  }

  /** Brukerstatistikk (snitt, antall, fordeling) for én oppskrift – deduplisert per bruker. */
  async statsForRecipe(recipeId: string): Promise<RecipeRatingStats> {
    return userRatingStats(recipeId, await this.listForRecipe(recipeId));
  }

  /** Histogram `[1★..5★]` (RecipeRating) for én oppskrift – deduplisert per bruker. */
  async aggregateForRecipe(recipeId: string) {
    return aggregateUserRatings(recipeId, await this.listForRecipe(recipeId));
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

  /**
   * Fjern en brukers egen stemme på en oppskrift (atomisk på (user_id, recipe_id)). Returnerer
   * `true` hvis en rad ble slettet, `false` hvis brukeren ikke hadde noen stemme der.
   */
  async deleteByUserRecipe(userId: string, recipeId: string): Promise<boolean> {
    this.assertIdPolicy(userId, "userId");
    this.assertIdPolicy(recipeId, "recipeId");
    return this.store.deleteByUserRecipe(userId, recipeId);
  }

  async clear(): Promise<void> {
    throw new RepositoryError("clear() er ikke støttet for SupabaseUserRatingRepository.");
  }
}
