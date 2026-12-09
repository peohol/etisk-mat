import { z } from "zod";
import { Clarification, type ClarificationStatus } from "@etisk-mat/domain";
import type { SupabaseClient } from "@etisk-mat/repository";
import type { ClarificationOutcome, ClarificationPort } from "./clarification";
import type { QueueRpc } from "./supabase";

/**
 * Adapteren for avklaringskøen del 2 (`agent_clarifications`, ADR 0183). Alle endringer går gjennom
 * databasefunksjonene i `20261209900000_agent_clarifications.sql`, som håndhever rolle, tilstand og
 * logging i samme transaksjon; lesing er et vanlig utvalg. Bygd på en generisk RPC (Supabase i drift,
 * `pg` i integrasjonstesten), som køporten.
 */

const TABLE = "agent_clarifications";

export function fromClarificationRow(row: Record<string, unknown>): Clarification {
  const iso = (value: unknown) =>
    value === null || value === undefined ? null : new Date(String(value)).toISOString();
  return Clarification.parse({
    id: row.id,
    status: row.status,
    title: row.title,
    question: row.question,
    background: row.background ?? "",
    recommendation: row.recommendation ?? "",
    options: row.options,
    recommendedOption: row.recommended_option ?? null,
    scope: row.scope,
    taskIds: row.task_ids ?? [],
    raisedBy: row.raised_by,
    raisedAt: iso(row.raised_at),
    answer: row.answer ?? null,
    chosenOption: row.chosen_option ?? null,
    decidedBy: row.decided_by ?? null,
    decidedAt: iso(row.decided_at),
    closedNote: row.closed_note ?? null,
    closedAt: iso(row.closed_at),
    updatedAt: iso(row.updated_at),
  });
}

const Envelope = z.object({
  ok: z.boolean(),
  code: z.string().optional(),
  created: z.boolean().optional(),
  clarification: z.record(z.string(), z.unknown()).optional(),
  unblocked_task_ids: z.array(z.string()).optional(),
});
type Envelope = z.infer<typeof Envelope>;

const KNOWN_CODES = new Set([
  "forbidden",
  "not_found",
  "not_open",
  "invalid_answer",
  "invalid_option",
  "unknown_task",
]);

function interpret<T>(raw: unknown, map: (envelope: Envelope) => T): ClarificationOutcome<T> {
  const envelope = Envelope.parse(raw);
  if (!envelope.ok) {
    const code = envelope.code && KNOWN_CODES.has(envelope.code) ? envelope.code : "forbidden";
    return { ok: false, code: code as Extract<ClarificationOutcome<T>, { ok: false }>["code"] };
  }
  return { ok: true, value: map(envelope) };
}

function requireRow(envelope: Envelope): Clarification {
  if (!envelope.clarification) throw new Error("Svaret mangler spørsmålet.");
  return fromClarificationRow(envelope.clarification);
}

/** Lesing: rader med gitte statuser (eller én bestemt id), sist endret først. */
export type ClarificationReader = (filter: {
  statuses?: ClarificationStatus[];
  id?: string;
  limit: number;
  offset?: number;
}) => Promise<Array<Record<string, unknown>>>;

export function createClarificationPort(
  rpc: QueueRpc,
  read: ClarificationReader,
): ClarificationPort {
  return {
    list: async ({ statuses, limit, offset }) =>
      (await read({ statuses, limit, offset })).map(fromClarificationRow),
    get: async (id) => {
      const [row] = await read({ id, limit: 1 });
      return row ? fromClarificationRow(row) : null;
    },
    raise: async (keyId, input) =>
      interpret(
        await rpc("agent_raise_clarification", {
          p_key_id: keyId,
          p_title: input.title,
          p_question: input.question,
          p_background: input.background,
          p_recommendation: input.recommendation,
          p_options: input.options,
          p_recommended_option: input.recommendedOption,
          p_scope: input.scope,
          p_task_ids: input.taskIds,
        }),
        (envelope) => ({ created: envelope.created === true, clarification: requireRow(envelope) }),
      ),
    decide: async (keyId, input) =>
      interpret(
        await rpc("agent_decide_clarification", {
          p_key_id: keyId,
          p_clarification_id: input.id,
          p_answer: input.answer,
          p_chosen_option: input.chosenOption,
          p_decided_by: input.decidedBy,
          p_scope: input.scope ?? null,
        }),
        (envelope) => ({
          clarification: requireRow(envelope),
          unblockedTaskIds: envelope.unblocked_task_ids ?? [],
        }),
      ),
    close: async (keyId, id, note) =>
      interpret(
        await rpc("agent_close_clarification", {
          p_key_id: keyId,
          p_clarification_id: id,
          p_note: note,
        }),
        requireRow,
      ),
  };
}

export function createSupabaseClarificationPort(client: SupabaseClient): ClarificationPort {
  const rpc: QueueRpc = async (fn, args) => {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw new Error(`${fn} feilet: ${error.message}`);
    return data;
  };
  return createClarificationPort(rpc, async ({ statuses, id, limit, offset = 0 }) => {
    let query = client
      .from(TABLE)
      .select("*")
      .order("updated_at", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + limit - 1);
    if (statuses) query = query.in("status", statuses);
    if (id) query = query.eq("id", id);
    const { data, error } = await query;
    if (error) throw new Error(`Lesing av avklaringer feilet: ${error.message}`);
    return (data ?? []) as Array<Record<string, unknown>>;
  });
}
