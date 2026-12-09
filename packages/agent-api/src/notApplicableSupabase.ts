import { GapNotApplicableMark } from "@etisk-mat/domain";
import type { SupabaseClient } from "@etisk-mat/repository";
import type { NotApplicableChangeOutcome, NotApplicablePort } from "./notApplicable";

/**
 * Supabase-adapteren for «ikke aktuelt»-merkinger (`ingredient_gap_not_applicable`, ADR 0178).
 * Server-side med service-role. Godkjenning og fjerning er ÉN betinget setning hver (samme hull, samme
 * begrunnelse, fortsatt ventende), så en kontroll aldri treffer en merking som er endret i mellomtiden.
 */

const TABLE = "ingredient_gap_not_applicable";
const UNIQUE_VIOLATION = "23505";

export function fromNotApplicableRow(row: Record<string, unknown>): GapNotApplicableMark {
  const iso = (value: unknown) =>
    value === null || value === undefined ? null : new Date(String(value)).toISOString();
  return GapNotApplicableMark.parse({
    ingredientId: row.ingredient_id,
    dimension: row.dimension,
    reason: row.reason,
    rationale: row.rationale,
    status: row.status,
    markedBy: row.marked_by,
    markedAt: iso(row.marked_at),
    reviewedBy: row.reviewed_by ?? null,
    reviewedAt: iso(row.reviewed_at),
    reviewNote: row.review_note ?? null,
  });
}

const CHANGED: NotApplicableChangeOutcome = {
  ok: false,
  code: "changed_since_mark",
  message:
    "Merkingen er endret, alt avgjort eller fjernet siden kontrollen ble bestilt. Ingenting er endret; gi fra deg oppgaven med blocked.",
};

export function createSupabaseNotApplicablePort(client: SupabaseClient): NotApplicablePort {
  const fail = (what: string, message: string): never => {
    throw new Error(`${what} feilet: ${message}`);
  };

  const findOne = async (ingredientId: string, dimension: string) => {
    const { data, error } = await client
      .from(TABLE)
      .select("*")
      .eq("ingredient_id", ingredientId)
      .eq("dimension", dimension)
      .maybeSingle();
    if (error) fail("Oppslag av merking", error.message);
    return data ? fromNotApplicableRow(data as Record<string, unknown>) : null;
  };

  /** Betinget endring av en ventende merking med samme begrunnelse; tomt svar = endret i mellomtiden. */
  const changePending = async (
    input: { ingredientId: string; dimension: string; rationale: string },
    change: "approve" | "delete",
    patch: Record<string, unknown> = {},
  ): Promise<NotApplicableChangeOutcome> => {
    const base = client.from(TABLE);
    const query = change === "approve" ? base.update(patch) : base.delete();
    const { data, error } = await query
      .eq("ingredient_id", input.ingredientId)
      .eq("dimension", input.dimension)
      .eq("rationale", input.rationale)
      .eq("status", "awaiting_review")
      .select("*");
    if (error) return { ok: false, code: "error", message: "Klarte ikke å lagre. Prøv igjen." };
    const rows = (data ?? []) as Array<Record<string, unknown>>;
    if (rows.length === 0) return CHANGED;
    return { ok: true, mark: change === "approve" ? fromNotApplicableRow(rows[0]!) : null };
  };

  return {
    async list() {
      const { data, error } = await client.from(TABLE).select("*");
      if (error) fail("Lesing av merkinger", error.message);
      return ((data ?? []) as Array<Record<string, unknown>>).map(fromNotApplicableRow);
    },

    async mark(input) {
      const { data, error } = await client
        .from(TABLE)
        .insert({
          ingredient_id: input.ingredientId,
          dimension: input.dimension,
          reason: input.reason,
          rationale: input.rationale,
          marked_by: input.markedBy,
          marked_by_key: input.markedByKeyId,
        })
        .select("*")
        .single();
      if (error) {
        if (error.code !== UNIQUE_VIOLATION) fail("Merking", error.message);
        const existing = await findOne(input.ingredientId, input.dimension);
        if (!existing) fail("Merking", "merkingen forsvant under samtidig endring");
        return { created: false, mark: existing! };
      }
      return { created: true, mark: fromNotApplicableRow(data as Record<string, unknown>) };
    },

    approve: (input) =>
      changePending(input, "approve", {
        status: "approved",
        reviewed_by: input.reviewedBy,
        reviewed_at: new Date().toISOString(),
        review_note: input.reviewNote,
      }),

    remove: (input) => changePending(input, "delete"),
  };
}
