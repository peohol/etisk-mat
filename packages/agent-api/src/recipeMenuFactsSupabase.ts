import { StoredMenuFacts } from "@etisk-mat/domain";
import type { SupabaseClient } from "@etisk-mat/repository";
import { MenuFactsReviewOutcome, type RecipeMenuFactsPort } from "./recipeMenuFacts";

/** Supabase-adapteren for opplysningene om retter (`recipe_menu_facts`). Server-side med service-role. */

const TABLE = "recipe_menu_facts";
const UNIQUE_VIOLATION = "23505";

const iso = (value: unknown) => (value == null ? null : new Date(String(value)).toISOString());

const parseRow = (row: Record<string, unknown>) =>
  StoredMenuFacts.safeParse({
    id: row.id,
    recipeId: row.recipe_id,
    facts: row.facts,
    basis: row.basis,
    stepsVersion: row.steps_version,
    status: row.status,
    proposedBy: row.proposed_by,
    proposedAt: iso(row.proposed_at),
    reviewedBy: row.reviewed_by ?? null,
    reviewedAt: iso(row.reviewed_at),
    reviewNote: row.review_note ?? null,
  });

export function fromMenuFactsRow(row: Record<string, unknown>): StoredMenuFacts {
  const parsed = parseRow(row);
  if (!parsed.success) throw parsed.error;
  return parsed.data;
}

export function createSupabaseRecipeMenuFactsPort(
  client: SupabaseClient,
): RecipeMenuFactsPort & { listApproved(): Promise<StoredMenuFacts[]> } {
  const list: RecipeMenuFactsPort["list"] = async (recipeId) => {
    const query = client.from(TABLE).select("*").neq("status", "replaced");
    const { data, error } = await (recipeId === undefined
      ? query
      : query.eq("recipe_id", recipeId));
    if (error) throw new Error(`Lesing av opplysninger om retter feilet: ${error.message}`);
    return ((data ?? []) as Array<Record<string, unknown>>).map(fromMenuFactsRow);
  };
  return {
    list,
    /** Det nettstedet viser. En rad som ikke lenger er gyldig, hoppes over, så den ikke skjuler de andre. */
    async listApproved() {
      const { data, error } = await client.from(TABLE).select("*").eq("status", "approved");
      if (error) throw new Error(`Lesing av opplysninger om retter feilet: ${error.message}`);
      return ((data ?? []) as Array<Record<string, unknown>>).flatMap((row) => {
        const parsed = parseRow(row);
        return parsed.success ? [parsed.data] : [];
      });
    },
    async propose(input) {
      const { data, error } = await client
        .from(TABLE)
        .insert({
          recipe_id: input.recipeId,
          facts: input.facts,
          basis: input.basis,
          steps_version: input.stepsVersion,
          proposed_by: input.proposedBy,
          proposed_by_key: input.proposedByKeyId,
        })
        .select("*")
        .single();
      if (!error) return { created: true, stored: fromMenuFactsRow(data) };
      const waiting =
        error.code === UNIQUE_VIOLATION
          ? (await list(input.recipeId)).find(({ status }) => status === "awaiting_review")
          : undefined;
      if (!waiting) throw new Error(`Lagring av forslaget feilet: ${error.message}`);
      return { created: false, stored: waiting };
    },
    async review(input) {
      const { data, error } = await client.rpc("review_recipe_menu_facts", {
        p_id: input.id,
        p_approve: input.approve,
        p_key_id: input.reviewedByKeyId,
        p_reviewer: input.reviewedBy,
        p_note: input.note,
      });
      if (error) throw new Error(`Kontroll av forslaget feilet: ${error.message}`);
      return MenuFactsReviewOutcome.parse(data);
    },
  };
}
