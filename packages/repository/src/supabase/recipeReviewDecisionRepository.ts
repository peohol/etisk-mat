import { RecipeReviewDecision } from "@etisk-mat/domain";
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
  fromRecipeReviewDecisionRow,
  toRecipeReviewDecisionRow,
  type RecipeReviewDecisionRowStore,
} from "./recipeReviewDecisionRow";
import { createSupabaseRecipeReviewDecisionStore } from "./recipeReviewDecisionStore";

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/**
 * Repository for admins oppskrifts-review-beslutninger, backet av `recipe_review_decisions`
 * (ADR 0082). «Supabase som fasit, filer som innboks».
 *
 * Kontrakt:
 *  - `upsert` tar `unknown` og validerer mot `RecipeReviewDecision`.
 *  - UUID-policy på beslutningens egen `id` (produksjon). `candidateId` er en pipeline-tekst-id
 *    (referanse til fil-køen) og policy-sjekkes IKKE.
 *  - `upsert` = «avgi/erstatt en beslutning»: én per kandidat (DB-upsert på `candidate_id`).
 */
export class SupabaseRecipeReviewDecisionRepository {
  private readonly store: RecipeReviewDecisionRowStore;
  private readonly policy: ProductionRepositoryPolicy;
  private readonly name = "RecipeReviewDecision";

  constructor(
    store: RecipeReviewDecisionRowStore,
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
  ): SupabaseRecipeReviewDecisionRepository {
    return new SupabaseRecipeReviewDecisionRepository(
      createSupabaseRecipeReviewDecisionStore(client),
      options,
    );
  }

  private validateAndCheck(input: unknown): RecipeReviewDecision {
    const result = validate(RecipeReviewDecision, input);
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

  /** Avgi/erstatt en review-beslutning for en kandidat (én per kandidat). */
  async upsert(input: unknown): Promise<RecipeReviewDecision> {
    const decision = this.validateAndCheck(input);
    await this.store.upsertByCandidate(toRecipeReviewDecisionRow(decision));
    return decision;
  }

  /**
   * Lagrer beslutningen bare når kandidaten ikke har en fra før (agentkontroll, ADR 0187): en
   * redaktørs beslutning overskrives aldri. `true` hvis den ble lagret.
   */
  async insertIfAbsent(input: unknown): Promise<boolean> {
    const decision = this.validateAndCheck(input);
    return this.store.insertIfAbsent(toRecipeReviewDecisionRow(decision));
  }

  /**
   * Erstatter en utdatert beslutning (`decidedForEarlierVersion`) med en ny for samme kandidat. Treffer bare den
   * oppgitte raden: `false` når den er byttet ut eller fjernet imens.
   */
  async replaceOutdated(previousId: string, input: unknown): Promise<boolean> {
    const decision = this.validateAndCheck(input);
    return this.store.replaceById(previousId, toRecipeReviewDecisionRow(decision));
  }

  async findById(id: string): Promise<RecipeReviewDecision | null> {
    if (!idMeetsPolicy(id, this.policy)) {
      return null;
    }
    const row = await this.store.selectById(id);
    return row === null ? null : fromRecipeReviewDecisionRow(row);
  }

  async getById(id: string): Promise<RecipeReviewDecision> {
    const found = await this.findById(id);
    if (found === null) {
      throw new EntityNotFoundError(this.name, id);
    }
    return found;
  }

  /** Beslutningen for én kandidat, eller `null` hvis den ikke er vurdert ennå. */
  async findByCandidate(candidateId: string): Promise<RecipeReviewDecision | null> {
    const row = await this.store.selectByCandidate(candidateId);
    return row === null ? null : fromRecipeReviewDecisionRow(row);
  }

  async list(): Promise<RecipeReviewDecision[]> {
    const rows = await this.store.selectAll();
    return rows.map((row) => fromRecipeReviewDecisionRow(row));
  }

  /** Fjern en beslutning (admin angrer). Returnerer `true` hvis en rad ble slettet. */
  async deleteByCandidate(candidateId: string): Promise<boolean> {
    return this.store.deleteByCandidate(candidateId);
  }
}
