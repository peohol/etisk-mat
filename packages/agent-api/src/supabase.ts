import { createSupabaseNewIngredientPort } from "./newIngredientsSupabase";
import { createSupabaseClarificationPort } from "./clarificationSupabase";
import { z } from "zod";
import {
  AgentQueueRejection,
  AgentRole,
  AgentTask,
  AgentTaskKind,
  AgentTaskStatus,
  type IngredientIdentity,
} from "@etisk-mat/domain";
import {
  SupabaseEvidenceItemRepository,
  SupabaseIngredientAdminStateRepository,
  SupabaseIngredientAliasRepository,
  SupabaseIngredientDisplayOverrideRepository,
  SupabaseIngredientRepository,
  SupabaseRecipeOverrideRepository,
  SupabaseRecipeRepository,
  type SupabaseClient,
} from "@etisk-mat/repository";
import type { AgentApiPorts, AuditPort, ContentPort, QueueOutcome, QueuePort } from "./ports";
import { applyDisplayOverrides } from "./displayOverrides";
import { corpusIngredientIdentity } from "./ingredientLookup";
import { createSupabaseIngredientNamePort } from "./ingredientNamesSupabase";

/**
 * Supabase-adapterne for agent-API-et (server-side, service-role). Køens tilstandsoverganger går
 * gjennom databasefunksjonene i `20261208150000_agent_queue.sql`; innhold leses via repository-laget
 * (samme validering som resten av appen).
 */

/** Rad i `agent_tasks` (snake_case) → domene. Validert, så et skjemaavvik feiler høyt. */
export function fromAgentTaskRow(row: Record<string, unknown>): AgentTask {
  return AgentTask.parse({
    id: row.id,
    kind: row.kind,
    subjectType: row.subject_type,
    subjectId: row.subject_id,
    subjectDetail: row.subject_detail,
    payload: row.payload ?? {},
    status: row.status,
    priority: row.priority,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    claimToken: row.claim_token ?? null,
    claimedBy: row.claimed_by ?? null,
    leaseExpiresAt: toIso(row.lease_expires_at),
    blockedReason: row.blocked_reason ?? null,
    result: row.result ?? null,
    lastNote: row.last_note ?? null,
    createdBy: row.created_by,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    completedAt: toIso(row.completed_at),
  });
}

/** Postgres/PostgREST gir tidsstempler i flere formater; domenet krever ISO 8601. */
function toIso(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return new Date(String(value)).toISOString();
}

/** Svaret fra køfunksjonene: `{ ok, code? , task?, claimed?, already_recorded?, created? }`. */
const RpcEnvelope = z.object({
  ok: z.boolean(),
  code: AgentQueueRejection.optional(),
  task: z.record(z.string(), z.unknown()).nullable().optional(),
  claimed: z.boolean().optional(),
  created: z.boolean().optional(),
  already_recorded: z.boolean().optional(),
});
type RpcEnvelope = z.infer<typeof RpcEnvelope>;

/** Felles tolkning av køsvaret, brukt både av Supabase-adapteren og pg-testene. */
export function interpretQueueEnvelope<T>(
  raw: unknown,
  map: (envelope: RpcEnvelope) => T,
): QueueOutcome<T> {
  const envelope = RpcEnvelope.parse(raw);
  if (!envelope.ok) return { ok: false, code: envelope.code ?? "forbidden" };
  return { ok: true, value: map(envelope) };
}

function requireTask(envelope: RpcEnvelope): AgentTask {
  if (!envelope.task) throw new Error("Køsvaret mangler oppgaven.");
  return fromAgentTaskRow(envelope.task);
}

/** Kaller en køfunksjon som tar navngitte parametere og returnerer jsonb. */
export type QueueRpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>;

/** Køporten bygd på en generisk RPC-kaller (Supabase i drift, `pg` i integrasjonstesten). */
export function createQueuePort(
  rpc: QueueRpc,
  reads: Pick<QueuePort, "counts" | "list" | "get">,
): QueuePort {
  return {
    ...reads,
    enqueue: async (input) => {
      const args = {
        p_kind: input.kind,
        p_subject_type: input.subjectType,
        p_subject_id: input.subjectId,
        p_subject_detail: input.subjectDetail,
        p_payload: input.payload,
        p_priority: input.priority,
        p_created_by: input.createdBy,
      };
      const outcome = interpretQueueEnvelope(
        await (input.blocked
          ? rpc("agent_enqueue_blocked_task", {
              ...args,
              p_blocked_reason: input.blocked.reason,
              p_note: input.blocked.note,
            })
          : rpc("agent_enqueue_task", args)),
        (envelope) => ({ created: envelope.created === true, task: requireTask(envelope) }),
      );
      if (!outcome.ok) throw new Error(`Kunne ikke opprette oppgave: ${outcome.code}`);
      return outcome.value;
    },
    claim: async (keyId, kinds, leaseSeconds, subjectDetails) =>
      interpretQueueEnvelope(
        await rpc("agent_claim_task", {
          p_key_id: keyId,
          p_kinds: kinds,
          p_lease_seconds: leaseSeconds,
          // Bare med når den brukes, så uttak uten avgrensning også virker før migrasjonen er kjørt.
          ...(subjectDetails ? { p_subject_details: subjectDetails } : {}),
        }),
        (envelope) =>
          envelope.claimed ? { claimed: true, task: requireTask(envelope) } : { claimed: false },
      ),
    heartbeat: async (keyId, taskId, claimToken, leaseSeconds) =>
      interpretQueueEnvelope(
        await rpc("agent_heartbeat_task", {
          p_key_id: keyId,
          p_task_id: taskId,
          p_claim_token: claimToken,
          p_lease_seconds: leaseSeconds,
        }),
        requireTask,
      ),
    release: async (keyId, taskId, claimToken, reason, note) =>
      interpretQueueEnvelope(
        await rpc("agent_release_task", {
          p_key_id: keyId,
          p_task_id: taskId,
          p_claim_token: claimToken,
          p_reason: reason,
          p_note: note,
        }),
        requireTask,
      ),
    complete: async (keyId, taskId, claimToken, result) =>
      interpretQueueEnvelope(
        await rpc("agent_complete_task", {
          p_key_id: keyId,
          p_task_id: taskId,
          p_claim_token: claimToken,
          p_result: result,
        }),
        (envelope) => ({
          alreadyRecorded: envelope.already_recorded === true,
          task: requireTask(envelope),
        }),
      ),
    answerBlocked: async (keyId, taskId, answer) =>
      interpretQueueEnvelope(
        await rpc("agent_answer_blocked_task", {
          p_key_id: keyId,
          p_task_id: taskId,
          p_answer: answer,
        }),
        requireTask,
      ),
    cancelSubject: async ({ kind, subjectType, subjectId, subjectDetail, reason }) =>
      z
        .number()
        .int()
        .parse(
          await rpc("agent_cancel_subject_tasks", {
            p_kind: kind,
            p_subject_type: subjectType,
            p_subject_id: subjectId,
            p_subject_detail: subjectDetail,
            p_reason: reason,
          }),
        ),
  };
}

function throwOnError<T>(
  result: { data: T | null; error: { message: string } | null },
  what: string,
): T {
  if (result.error) throw new Error(`${what} feilet: ${result.error.message}`);
  return result.data as T;
}

function createSupabaseQueuePort(client: SupabaseClient): QueuePort {
  const rpc: QueueRpc = async (fn, args) => throwOnError(await client.rpc(fn, args), fn);
  return createQueuePort(rpc, {
    counts: async () => {
      const rows = throwOnError(
        await client.from("agent_tasks").select("kind,status"),
        "Telling av agentoppgaver",
      ) as Array<{ kind: string; status: string }>;
      const counts = new Map<
        string,
        { kind: AgentTaskKind; status: AgentTaskStatus; count: number }
      >();
      for (const row of rows) {
        const key = `${row.kind}|${row.status}`;
        const entry = counts.get(key) ?? {
          kind: AgentTaskKind.parse(row.kind),
          status: AgentTaskStatus.parse(row.status),
          count: 0,
        };
        entry.count += 1;
        counts.set(key, entry);
      }
      return [...counts.values()];
    },
    list: async ({ statuses, kinds, subjectDetails, limit, offset = 0 }) => {
      let query = client
        .from("agent_tasks")
        .select("*")
        .in("status", statuses)
        .order("priority", { ascending: false })
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(offset, offset + limit - 1);
      if (kinds) query = query.in("kind", kinds);
      if (subjectDetails) query = query.in("subject_detail", subjectDetails);
      const rows = throwOnError(await query, "Liste agentoppgaver") as Record<string, unknown>[];
      return rows.map(fromAgentTaskRow);
    },
    get: async (taskId) => {
      const row = throwOnError(
        await client.from("agent_tasks").select("*").eq("id", taskId).maybeSingle(),
        "Hente agentoppgave",
      ) as Record<string, unknown> | null;
      return row ? fromAgentTaskRow(row) : null;
    },
  });
}

function createSupabaseContentPort(
  client: SupabaseClient,
  identity: IngredientIdentity,
): ContentPort {
  const recipes = SupabaseRecipeRepository.fromSupabaseClient(client);
  const recipeOverrides = SupabaseRecipeOverrideRepository.fromSupabaseClient(client);
  const ingredients = SupabaseIngredientRepository.fromSupabaseClient(client);
  const aliases = SupabaseIngredientAliasRepository.fromSupabaseClient(client);
  const evidence = SupabaseEvidenceItemRepository.fromSupabaseClient(client);
  const adminStates = SupabaseIngredientAdminStateRepository.fromSupabaseClient(client);
  const displayOverrides = SupabaseIngredientDisplayOverrideRepository.fromSupabaseClient(client);
  return {
    listRecipes: () => recipes.list(),
    listRecipeOverrides: () => recipeOverrides.list(),
    // Redaktørens overlegg (navn/kategori) og slettinger gjelder også for agentene. Kan de ikke leses,
    // brukes databasens verdier som før.
    listIngredients: async () => {
      const [rows, overrides, states] = await Promise.all([
        ingredients.list(),
        displayOverrides.list().catch(() => []),
        adminStates.list().catch(() => []),
      ]);
      const deleted = new Set(states.map((state) => identity.databaseId(state.ingredientKey)));
      return applyDisplayOverrides(
        rows.filter((row) => !deleted.has(row.id)),
        overrides,
        identity,
      );
    },
    listAliases: async () =>
      (await aliases.list()).map((alias) => ({
        ingredientId: alias.ingredientId,
        alias: alias.alias,
      })),
    listEvidenceForSubject: (subjectId) => evidence.listWhere({ subjectId }),
  };
}

interface KeyRow {
  id: string;
  label: string;
  role: string;
}

/** Tilkoblingen et tilgangstoken fra innloggingen hører til (#812), eller null når det er ukjent eller utløpt. */
async function findAccessTokenOwner(
  client: SupabaseClient,
  tokenHash: string,
): Promise<KeyRow | null> {
  const rows = throwOnError(
    await client.rpc("agent_key_for_access_token", { p_token_hash: tokenHash }),
    "Oppslag av tilgangstoken",
  ) as KeyRow[] | null;
  return rows?.[0] ?? null;
}

function createSupabaseAuditPort(client: SupabaseClient): AuditPort {
  return {
    findCallerByKeyHash: async (keyHash) => {
      const row = throwOnError(
        await client
          .from("agent_keys")
          .select("id,label,role")
          .eq("key_hash", keyHash)
          .is("revoked_at", null)
          .maybeSingle(),
        "Oppslag av agentnøkkel",
      ) as KeyRow | null;
      const owner = row ?? (await findAccessTokenOwner(client, keyHash));
      if (!owner) return null;
      return { keyId: owner.id, label: owner.label, role: AgentRole.parse(owner.role) };
    },
    logEvent: async (event) => {
      throwOnError(
        await client.rpc("agent_log_event", {
          p_key_id: event.keyId,
          p_task_id: event.taskId,
          p_action: event.action,
          p_outcome: event.outcome,
          p_detail: event.detail,
        }),
        "Logging av agenthendelse",
      );
    },
  };
}

export function createSupabaseAgentApiPorts(
  client: SupabaseClient,
  ingredientIdentity: IngredientIdentity = corpusIngredientIdentity,
): AgentApiPorts {
  return {
    ingredientIdentity,
    queue: createSupabaseQueuePort(client),
    content: createSupabaseContentPort(client, ingredientIdentity),
    audit: createSupabaseAuditPort(client),
    newIngredients: createSupabaseNewIngredientPort(client),
    ingredientNames: createSupabaseIngredientNamePort(client),
    clarifications: createSupabaseClarificationPort(client),
  };
}
