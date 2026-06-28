import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type {
  ReviewResolutionAuditRow,
  ReviewResolutionAuditRowStore,
} from "./reviewResolutionAuditRow";

const TABLE = "review_resolution_audit";

/**
 * Supabase-adapter for `review_resolution_audit` (ADR 0122). APPEND-ONLY: kun `insert` + lesninger,
 * ingen update/delete. Lesninger sorteres nyeste først (`recorded_at` synkende).
 */
export function createSupabaseReviewResolutionAuditStore(
  client: SupabaseClient,
): ReviewResolutionAuditRowStore {
  return {
    async insert(row: ReviewResolutionAuditRow): Promise<void> {
      const { error } = await client.from(TABLE).insert(row);
      if (error) {
        throw new RepositoryError(`Supabase insert feilet: ${error.message}`);
      }
    },

    async selectByIssue(issueId: string): Promise<ReviewResolutionAuditRow[]> {
      const { data, error } = await client
        .from(TABLE)
        .select("*")
        .eq("issue_id", issueId)
        .order("recorded_at", { ascending: false });
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as ReviewResolutionAuditRow[] | null) ?? [];
    },

    async selectByCandidate(candidateId: string): Promise<ReviewResolutionAuditRow[]> {
      const { data, error } = await client
        .from(TABLE)
        .select("*")
        .eq("candidate_id", candidateId)
        .order("recorded_at", { ascending: false });
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as ReviewResolutionAuditRow[] | null) ?? [];
    },

    async selectAll(): Promise<ReviewResolutionAuditRow[]> {
      const { data, error } = await client
        .from(TABLE)
        .select("*")
        .order("recorded_at", { ascending: false });
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as ReviewResolutionAuditRow[] | null) ?? [];
    },
  };
}
