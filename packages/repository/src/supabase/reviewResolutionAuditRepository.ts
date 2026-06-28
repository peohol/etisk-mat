import { ReviewResolutionAuditEntry, auditEntriesForIssue } from "@etisk-mat/domain";
import { validate } from "@etisk-mat/validation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError, RepositoryValidationError } from "../errors";
import {
  DEFAULT_PRODUCTION_POLICY,
  FIXTURE_POLICY,
  idMeetsPolicy,
  type ProductionRepositoryOptions,
  type ProductionRepositoryPolicy,
} from "../policy";
import {
  fromReviewResolutionAuditRow,
  toReviewResolutionAuditRow,
  type ReviewResolutionAuditRowStore,
} from "./reviewResolutionAuditRow";
import { createSupabaseReviewResolutionAuditStore } from "./reviewResolutionAuditStore";

const DEFAULT_OPTIONS: ProductionRepositoryOptions = {
  context: { environment: "production" },
};

/** Sorter audit-hendelser nyeste først (parset instant, streng-fallback). Speiler `auditEntriesForIssue`. */
function newestFirst(entries: ReviewResolutionAuditEntry[]): ReviewResolutionAuditEntry[] {
  return entries.slice().sort((a, b) => {
    const delta = Date.parse(b.recordedAt) - Date.parse(a.recordedAt);
    return delta !== 0 ? delta : b.recordedAt.localeCompare(a.recordedAt);
  });
}

/**
 * Repository for den append-only review-audit-loggen (ADR 0122), backet av `review_resolution_audit`.
 * `review_resolutions` holder gjeldende beslutning (én rad per issue); denne loggen er det fullstendige
 * hendelses-sporet ved siden av, slik at angre/overskriving ikke lenger er sporløst.
 *
 * Kontrakt:
 *  - `append` tar `unknown`, validerer mot `ReviewResolutionAuditEntry` og UUID-policy på raden, og
 *    skriver ÉN ny rad. INGEN update/delete – loggen er uforanderlig.
 *  - lesningene returnerer hendelser NYESTE først.
 */
export class SupabaseReviewResolutionAuditRepository {
  private readonly store: ReviewResolutionAuditRowStore;
  private readonly policy: ProductionRepositoryPolicy;
  private readonly name = "ReviewResolutionAuditEntry";

  constructor(
    store: ReviewResolutionAuditRowStore,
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
  ): SupabaseReviewResolutionAuditRepository {
    return new SupabaseReviewResolutionAuditRepository(
      createSupabaseReviewResolutionAuditStore(client),
      options,
    );
  }

  private validateAndCheck(input: unknown): ReviewResolutionAuditEntry {
    const result = validate(ReviewResolutionAuditEntry, input);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    const entry = result.data;
    if (!idMeetsPolicy(entry.id, this.policy)) {
      throw new RepositoryError(
        `Id "${entry.id}" tilfredsstiller ikke lagringspolicyen (produksjon krever UUID).`,
      );
    }
    return entry;
  }

  /** Legg til en ny audit-hendelse (append-only). */
  async append(input: unknown): Promise<ReviewResolutionAuditEntry> {
    const entry = this.validateAndCheck(input);
    await this.store.insert(toReviewResolutionAuditRow(entry));
    return entry;
  }

  /** Hendelses-historikken for ett issue, nyeste først. */
  async listByIssue(issueId: string): Promise<ReviewResolutionAuditEntry[]> {
    const rows = await this.store.selectByIssue(issueId);
    return auditEntriesForIssue(rows.map(fromReviewResolutionAuditRow), issueId);
  }

  /** Hendelses-historikken for én kandidat (oppskrift), nyeste først. */
  async listByCandidate(candidateId: string): Promise<ReviewResolutionAuditEntry[]> {
    const rows = await this.store.selectByCandidate(candidateId);
    return newestFirst(rows.map(fromReviewResolutionAuditRow));
  }

  /** Hele audit-loggen, nyeste først. */
  async list(): Promise<ReviewResolutionAuditEntry[]> {
    const rows = await this.store.selectAll();
    return newestFirst(rows.map(fromReviewResolutionAuditRow));
  }
}
