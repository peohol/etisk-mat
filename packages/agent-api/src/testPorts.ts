import type { AgentRole, AgentTask, Ingredient, Recipe } from "@etisk-mat/domain";
import { hashAgentKey } from "./auth";
import type { AgentApiPorts, Caller, EnqueueInput, QueuePort } from "./ports";

/** Delte testfiksturer for agent-API-et: kjente nøkler, en ferdig oppgave og falske porter. */

export const KEYS: Record<string, Caller> = {
  [hashAgentKey("nokkel-les-0000000000000")]: { keyId: "k-les", role: "les", label: "les" },
  [hashAgentKey("nokkel-kunnskap-000000000")]: {
    keyId: "k-kun",
    role: "kunnskap",
    label: "tråd A",
  },
  [hashAgentKey("nokkel-kontroll-00000000")]: {
    keyId: "k-kon",
    role: "kontroll",
    label: "kontroll",
  },
  [hashAgentKey("nokkel-koordinator-000000")]: {
    keyId: "k-koo",
    role: "koordinator",
    label: "koord",
  },
  [hashAgentKey("nokkel-bilder-0000000000")]: { keyId: "k-bil", role: "bilder", label: "bilder" },
};
export const KEY_FOR: Record<AgentRole | "ukjent", string> = {
  les: "nokkel-les-0000000000000",
  kunnskap: "nokkel-kunnskap-000000000",
  koordinator: "nokkel-koordinator-000000",
  kontroll: "nokkel-kontroll-00000000",
  bilder: "nokkel-bilder-0000000000",
  ukjent: "nokkel-finnes-ikke-00000",
};

export const TASK: AgentTask = {
  id: "1b0f6a9e-2c1d-4c4e-9f5a-0e7c1f2a3b4c",
  kind: "fill_gap",
  subjectType: "ingredient",
  subjectId: "ing-feta",
  subjectDetail: "price",
  payload: {},
  status: "done",
  priority: 0,
  attempts: 1,
  maxAttempts: 3,
  claimToken: null,
  claimedBy: null,
  leaseExpiresAt: null,
  blockedReason: null,
  result: { summary: "ferdig", _claim_token: "skal-ikke-ut" },
  lastNote: null,
  createdBy: "system",
  createdAt: "2026-12-08T15:00:00.000Z",
  updatedAt: "2026-12-08T15:00:00.000Z",
  completedAt: "2026-12-08T15:05:00.000Z",
};

export function fakePorts() {
  const events: Array<{ action: string; outcome: string; detail: Record<string, unknown> }> = [];
  const claims: Array<{ keyId: string; kinds: unknown; subjectDetails?: string[] }> = [];
  const ports: AgentApiPorts = {
    audit: {
      findCallerByKeyHash: async (hash) => KEYS[hash] ?? null,
      logEvent: async (event) => {
        events.push(event);
      },
    },
    content: {
      listRecipes: async () =>
        [
          {
            id: "r1",
            slug: "gresk-salat",
            title: "Gresk salat med vannmelon",
            status: "published",
          },
        ] as Recipe[],
      listRecipeOverrides: async () => [],
      listIngredients: async () =>
        [
          { id: "i1", slug: "feta", canonicalName: "Fetaost", category: "dairy" },
          { id: "i2", slug: "havregryn", canonicalName: "Havregryn", category: "grain" },
        ] as unknown as Ingredient[],
      listAliases: async () => [{ ingredientId: "i2", alias: "Havreflak" }],
      listEvidenceForSubject: async () => [],
    },
    queue: {
      counts: async () => [],
      list: async () => [TASK],
      get: async (id) => (id === TASK.id ? TASK : null),
      enqueue: async () => ({ created: true, task: TASK }),
      claim: async (keyId, kinds, _leaseSeconds, subjectDetails) => {
        claims.push({ keyId, kinds, ...(subjectDetails ? { subjectDetails } : {}) });
        return { ok: true, value: { claimed: false } };
      },
      heartbeat: async () => ({ ok: false, code: "lease_expired" }),
      release: async () => ({ ok: true, value: TASK }),
      complete: async () => ({ ok: true, value: { alreadyRecorded: false, task: TASK } }),
      answerBlocked: async () => ({ ok: false, code: "not_blocked" }),
      cancelSubject: async () => 0,
    },
  };
  return { ports, events, claims };
}

/**
 * Køen i minnet med samme semantikk som databasen for det testene trenger: dedup på aktive oppgaver,
 * blokkering ved opprettelse, heartbeat bare for reserverte og levering. Brukes av flyttestene.
 */
export function memoryQueue(base: QueuePort) {
  const tasks = new Map<string, AgentTask>();
  let counter = 0;
  const active = (task: AgentTask) => ["pending", "claimed", "blocked"].includes(task.status);
  const queue: QueuePort = {
    ...base,
    list: async (filter: {
      statuses: string[];
      kinds?: string[];
      subjectDetails?: string[];
      limit: number;
      offset?: number;
    }) =>
      [...tasks.values()]
        .filter(
          (task) =>
            filter.statuses.includes(task.status) &&
            (!filter.kinds || filter.kinds.includes(task.kind)) &&
            (!filter.subjectDetails || filter.subjectDetails.includes(task.subjectDetail)),
        )
        .slice(filter.offset ?? 0, (filter.offset ?? 0) + filter.limit),
    get: async (taskId: string) => tasks.get(taskId) ?? null,
    heartbeat: async (_key: string, taskId: string) => {
      const task = tasks.get(taskId);
      return task?.status === "claimed"
        ? { ok: true as const, value: task }
        : { ok: false as const, code: "not_claimed" as const };
    },
    complete: async (_key: string, taskId: string, _token: string, result: object) => {
      const task = tasks.get(taskId)!;
      tasks.set(taskId, { ...task, status: "done", result: result as AgentTask["result"] });
      return { ok: true as const, value: { alreadyRecorded: false, task } };
    },
    answerBlocked: async (_key: string, taskId: string, answer: string) => {
      const task = tasks.get(taskId);
      if (task?.status !== "blocked") return { ok: false as const, code: "not_blocked" as const };
      const earlier = task.payload.clarifications;
      const reopened: AgentTask = {
        ...task,
        status: "pending",
        blockedReason: null,
        payload: {
          ...task.payload,
          clarifications: [...(Array.isArray(earlier) ? earlier : []), { answer }],
        },
      };
      tasks.set(taskId, reopened);
      return { ok: true as const, value: reopened };
    },
    cancelSubject: async ({ kind, subjectId, subjectDetail }) => {
      const hits = [...tasks.values()].filter(
        (task) =>
          active(task) &&
          task.kind === kind &&
          task.subjectId === subjectId &&
          task.subjectDetail === subjectDetail,
      );
      for (const task of hits) tasks.set(task.id, { ...task, status: "cancelled" });
      return hits.length;
    },
    enqueue: async (input: EnqueueInput) => {
      const existing = [...tasks.values()].find(
        (task) =>
          active(task) &&
          task.kind === input.kind &&
          task.subjectId === input.subjectId &&
          task.subjectDetail === input.subjectDetail,
      );
      if (existing) return { created: false, task: existing };
      counter += 1;
      const task: AgentTask = {
        ...TASK,
        id: `00000000-0000-4000-8000-${String(counter).padStart(12, "0")}`,
        kind: input.kind,
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        subjectDetail: input.subjectDetail,
        payload: input.payload,
        priority: input.priority,
        status: input.blocked ? "blocked" : "pending",
        createdAt: new Date(Date.UTC(2026, 11, 9, 13, 0, counter)).toISOString(),
        blockedReason: input.blocked?.reason ?? null,
        result: null,
      };
      tasks.set(task.id, task);
      return { created: true, task };
    },
  };
  /** Simulerer claim_task for én oppgave. */
  const claim = (taskId: string) => {
    const task = tasks.get(taskId)!;
    tasks.set(taskId, { ...task, status: "claimed" });
  };
  const find = (kind: string, subject: string) =>
    [...tasks.values()].filter((task) => task.kind === kind && task.subjectId === subject);
  return { queue, tasks, claim, find };
}
