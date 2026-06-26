import { RecipeSubmission, RecipeSubmissionStatus } from "@etisk-mat/domain";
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
  fromRecipeSubmissionRow,
  toRecipeSubmissionRow,
  type RecipeSubmissionRowStore,
} from "./recipeSubmissionRow";
import { createSupabaseRecipeSubmissionStore } from "./recipeSubmissionStore";

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/**
 * Repository for admin-innsendte oppskriftskandidater, backet av `recipe_submissions` (ADR 0110).
 * «Supabase som fasit»: admin limer inn fritekst → én rad her med provenance, klar til pipeline-intak.
 *
 * Kontrakt:
 *  - `create` tar `unknown` og validerer mot `RecipeSubmission` (insert, ikke upsert – hver innsending
 *    er en ny kandidat).
 *  - UUID-policy på `id` i produksjon (settes server-side, aldri fra klienten).
 *  - `setStatus` flytter innboks-statusen (inbox → queued/discarded).
 */
export class SupabaseRecipeSubmissionRepository {
  private readonly store: RecipeSubmissionRowStore;
  private readonly policy: ProductionRepositoryPolicy;
  private readonly name = "RecipeSubmission";

  constructor(
    store: RecipeSubmissionRowStore,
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
  ): SupabaseRecipeSubmissionRepository {
    return new SupabaseRecipeSubmissionRepository(
      createSupabaseRecipeSubmissionStore(client),
      options,
    );
  }

  private validateAndCheck(input: unknown): RecipeSubmission {
    const result = validate(RecipeSubmission, input);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    const submission = result.data;
    if (!idMeetsPolicy(submission.id, this.policy)) {
      throw new RepositoryError(
        `Id "${submission.id}" tilfredsstiller ikke lagringspolicyen (produksjon krever UUID).`,
      );
    }
    return submission;
  }

  /** Lagre en ny innsending (insert). */
  async create(input: unknown): Promise<RecipeSubmission> {
    const submission = this.validateAndCheck(input);
    await this.store.insert(toRecipeSubmissionRow(submission));
    return submission;
  }

  async findById(id: string): Promise<RecipeSubmission | null> {
    if (!idMeetsPolicy(id, this.policy)) {
      return null;
    }
    const row = await this.store.selectById(id);
    return row === null ? null : fromRecipeSubmissionRow(row);
  }

  async getById(id: string): Promise<RecipeSubmission> {
    const found = await this.findById(id);
    if (found === null) {
      throw new EntityNotFoundError(this.name, id);
    }
    return found;
  }

  /** Alle innsendinger (nyeste først). */
  async list(): Promise<RecipeSubmission[]> {
    const rows = await this.store.selectAll();
    return rows.map((row) => fromRecipeSubmissionRow(row));
  }

  /** Flytt innboks-statusen. Returnerer `true` hvis raden ble oppdatert. */
  async setStatus(id: string, status: RecipeSubmissionStatus, now: string): Promise<boolean> {
    const parsed = RecipeSubmissionStatus.safeParse(status);
    if (!parsed.success) {
      throw new RepositoryError(`Ukjent innboks-status: ${String(status)}`);
    }
    if (!idMeetsPolicy(id, this.policy)) {
      throw new RepositoryError(`Id "${id}" tilfredsstiller ikke lagringspolicyen.`);
    }
    return this.store.updateStatus(id, parsed.data, now);
  }

  /** Slett en innsending (admin angrer). */
  async deleteById(id: string): Promise<boolean> {
    return this.store.deleteById(id);
  }
}
