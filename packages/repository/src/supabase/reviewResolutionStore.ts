import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type { ReviewResolutionRow, ReviewResolutionRowStore } from "./reviewResolutionRow";

const TABLE = "review_resolutions";

/** Supabase-adapter for `review_resolutions`. Upsert skjer på `issue_id`. */
export function createSupabaseReviewResolutionStore(
  client: SupabaseClient,
): ReviewResolutionRowStore {
  return {
    async upsertByIssue(row: ReviewResolutionRow): Promise<void> {
      const { error } = await client.from(TABLE).upsert(row, { onConflict: "issue_id" });
      if (error) {
        throw new RepositoryError(`Supabase upsert feilet: ${error.message}`);
      }
    },

    async insertIfAbsent(row: ReviewResolutionRow): Promise<boolean> {
      const { data, error } = await client
        .from(TABLE)
        .upsert(row, { onConflict: "issue_id", ignoreDuplicates: true })
        .select("id");
      if (error) {
        throw new RepositoryError(`Supabase insert feilet: ${error.message}`);
      }
      return (data ?? []).length > 0;
    },

    async replaceById(previousId: string, row: ReviewResolutionRow): Promise<boolean> {
      const { data, error } = await client
        .from(TABLE)
        .update(row)
        .eq("id", previousId)
        .eq("issue_id", row.issue_id)
        .select("id");
      if (error) {
        throw new RepositoryError(`Supabase update feilet: ${error.message}`);
      }
      return (data ?? []).length > 0;
    },

    async selectById(id: string): Promise<ReviewResolutionRow | null> {
      const { data, error } = await client.from(TABLE).select("*").eq("id", id).maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as ReviewResolutionRow | null) ?? null;
    },

    async selectByIssue(issueId: string): Promise<ReviewResolutionRow | null> {
      const { data, error } = await client
        .from(TABLE)
        .select("*")
        .eq("issue_id", issueId)
        .maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as ReviewResolutionRow | null) ?? null;
    },

    async selectAll(): Promise<ReviewResolutionRow[]> {
      const { data, error } = await client.from(TABLE).select("*");
      if (error) {
        throw new RepositoryError(`Supabase select feilet: ${error.message}`);
      }
      return (data as ReviewResolutionRow[] | null) ?? [];
    },

    async deleteByIssue(issueId: string): Promise<boolean> {
      const { data, error } = await client
        .from(TABLE)
        .delete()
        .eq("issue_id", issueId)
        .select("id");
      if (error) {
        throw new RepositoryError(`Supabase delete feilet: ${error.message}`);
      }
      return ((data as unknown[] | null) ?? []).length > 0;
    },
  };
}
