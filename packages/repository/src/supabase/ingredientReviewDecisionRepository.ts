import { IngredientReviewDecision } from "@etisk-mat/domain";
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
import {
  fromIngredientReviewDecisionRow,
  toIngredientReviewDecisionRow,
  type IngredientReviewDecisionRowStore,
} from "./ingredientReviewDecisionRow";
import { createSupabaseIngredientReviewDecisionStore } from "./ingredientReviewDecisionStore";

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/**
 * Repository for admins ingrediens-review-beslutninger, backet av `ingredient_review_decisions`
 * (ADR 0062). «Supabase som fasit, filer som innboks».
 *
 * Kontrakt:
 *  - `save`/`upsert` tar `unknown` og validerer mot `IngredientReviewDecision`.
 *  - UUID-policy på beslutningens egen `id` (produksjon). `ingredientId`/`matchedIngredientId` er
 *    pipeline-/korpus-tekst-id-er (referanser til fil-køen) og policy-sjekkes IKKE.
 *  - `upsert` = «avgi/erstatt en beslutning»: én per ingrediens (DB-upsert på `ingredient_id`).
 */
export class SupabaseIngredientReviewDecisionRepository {
  private readonly store: IngredientReviewDecisionRowStore;
  private readonly policy: ProductionRepositoryPolicy;
  private readonly name = "IngredientReviewDecision";

  constructor(
    store: IngredientReviewDecisionRowStore,
    options: ProductionRepositoryOptions = DEFAULT_OPTIONS,
  ) {
    this.store = store;
    const base =
      options.context.environment === "production" ? DEFAULT_PRODUCTION_POLICY : FIXTURE_POLICY;
    this.policy = { ...base, ...(options.production ?? {}) };
  }

  static fromSupabaseClient(
    client: SupabaseClient,
    options: ProductionRepositoryOptions = DEFAULT_OPTIONS,
  ): SupabaseIngredientReviewDecisionRepository {
    return new SupabaseIngredientReviewDecisionRepository(
      createSupabaseIngredientReviewDecisionStore(client),
      options,
    );
  }

  private validateAndCheck(input: unknown): IngredientReviewDecision {
    const result = validate(IngredientReviewDecision, input);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    const decision = result.data;
    if (!idMeetsPolicy(decision.id, this.policy)) {
      throw new RepositoryError(
        `Id "${decision.id}" tilfredsstiller ikke lagringspolicyen (produksjon krever UUID).`,
      );
    }
    return decision;
  }

  /** Avgi/erstatt en review-beslutning for en ingrediens (én per ingrediens). */
  async upsert(input: unknown): Promise<IngredientReviewDecision> {
    const decision = this.validateAndCheck(input);
    await this.store.upsertByIngredient(toIngredientReviewDecisionRow(decision));
    return decision;
  }

  async findById(id: string): Promise<IngredientReviewDecision | null> {
    if (!idMeetsPolicy(id, this.policy)) {
      return null;
    }
    const row = await this.store.selectById(id);
    return row === null ? null : fromIngredientReviewDecisionRow(row);
  }

  async getById(id: string): Promise<IngredientReviewDecision> {
    const found = await this.findById(id);
    if (found === null) {
      throw new EntityNotFoundError(this.name, id);
    }
    return found;
  }

  /** Beslutningen for én ingrediens, eller `null` hvis den ikke er vurdert ennå. */
  async findByIngredient(ingredientId: string): Promise<IngredientReviewDecision | null> {
    const row = await this.store.selectByIngredient(ingredientId);
    return row === null ? null : fromIngredientReviewDecisionRow(row);
  }

  async list(): Promise<IngredientReviewDecision[]> {
    const rows = await this.store.selectAll();
    return rows.map((row) => fromIngredientReviewDecisionRow(row));
  }

  /** Fjern en beslutning (admin angrer). Returnerer `true` hvis en rad ble slettet. */
  async deleteByIngredient(ingredientId: string): Promise<boolean> {
    return this.store.deleteByIngredient(ingredientId);
  }
}
