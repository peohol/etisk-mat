import { ReviewResolution } from "@etisk-mat/domain";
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
  fromReviewResolutionRow,
  toReviewResolutionRow,
  type ReviewResolutionRowStore,
} from "./reviewResolutionRow";
import { createSupabaseReviewResolutionStore } from "./reviewResolutionStore";

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/**
 * Repository for admins review-resolusjoner, backet av `review_resolutions` (ADR 0102).
 * «Supabase som fasit, filer som innboks»: `ReviewIssue` lever som fil-artefakt; admins beslutning om
 * hvert issue lagres HER.
 *
 * Kontrakt:
 *  - `upsert` tar `unknown` og validerer mot `ReviewResolution`.
 *  - UUID-policy på resolusjonens egen `id` (produksjon). `issueId` er en pipeline-tekst-id
 *    (referanse til fil-issuet) og policy-sjekkes IKKE.
 *  - `upsert` = «avgi/erstatt en beslutning»: én per issue (DB-upsert på `issue_id`).
 */
export class SupabaseReviewResolutionRepository {
  private readonly store: ReviewResolutionRowStore;
  private readonly policy: ProductionRepositoryPolicy;
  private readonly name = "ReviewResolution";

  constructor(
    store: ReviewResolutionRowStore,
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
  ): SupabaseReviewResolutionRepository {
    return new SupabaseReviewResolutionRepository(
      createSupabaseReviewResolutionStore(client),
      options,
    );
  }

  private validateAndCheck(input: unknown): ReviewResolution {
    const result = validate(ReviewResolution, input);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    const resolution = result.data;
    if (!idMeetsPolicy(resolution.id, this.policy)) {
      throw new RepositoryError(
        `Id "${resolution.id}" tilfredsstiller ikke lagringspolicyen (produksjon krever UUID).`,
      );
    }
    return resolution;
  }

  /** Avgi/erstatt en resolusjon for et issue (én per issue). */
  async upsert(input: unknown): Promise<ReviewResolution> {
    const resolution = this.validateAndCheck(input);
    await this.store.upsertByIssue(toReviewResolutionRow(resolution));
    return resolution;
  }

  /**
   * Lagrer en beslutning bare når issuet ikke har en fra før (agentkøen, ADR 0181): en redaktørs
   * beslutning overskrives aldri. `false` når issuet allerede var avgjort.
   */
  async insertIfAbsent(input: unknown): Promise<boolean> {
    const resolution = this.validateAndCheck(input);
    return this.store.insertIfAbsent(toReviewResolutionRow(resolution));
  }

  /**
   * Erstatter en utdatert beslutning (tatt for en annen linje, `resolutionAppliesToIssue`) med en ny for
   * samme issue. Treffer bare den oppgitte raden: `false` når den er byttet ut eller fjernet imens.
   */
  async replaceOutdated(previousId: string, input: unknown): Promise<boolean> {
    const resolution = this.validateAndCheck(input);
    return this.store.replaceById(previousId, toReviewResolutionRow(resolution));
  }

  async findById(id: string): Promise<ReviewResolution | null> {
    if (!idMeetsPolicy(id, this.policy)) {
      return null;
    }
    const row = await this.store.selectById(id);
    return row === null ? null : fromReviewResolutionRow(row);
  }

  async getById(id: string): Promise<ReviewResolution> {
    const found = await this.findById(id);
    if (found === null) {
      throw new EntityNotFoundError(this.name, id);
    }
    return found;
  }

  /** Resolusjonen for ett issue, eller `null` hvis det ikke er vurdert ennå. */
  async findByIssue(issueId: string): Promise<ReviewResolution | null> {
    const row = await this.store.selectByIssue(issueId);
    return row === null ? null : fromReviewResolutionRow(row);
  }

  async list(): Promise<ReviewResolution[]> {
    const rows = await this.store.selectAll();
    return rows.map((row) => fromReviewResolutionRow(row));
  }

  /** Fjern en resolusjon (admin angrer). Returnerer `true` hvis en rad ble slettet. */
  async deleteByIssue(issueId: string): Promise<boolean> {
    return this.store.deleteByIssue(issueId);
  }
}
