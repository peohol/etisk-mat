import type { AgentRole, AgentTask, Ingredient, Recipe } from "@etisk-mat/domain";
import { hashAgentKey } from "./auth";
import type { AgentApiPorts, Caller } from "./ports";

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
};
export const KEY_FOR: Record<AgentRole | "ukjent", string> = {
  les: "nokkel-les-0000000000000",
  kunnskap: "nokkel-kunnskap-000000000",
  koordinator: "nokkel-koordinator-000000",
  kontroll: "nokkel-kontroll-00000000",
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
  const claims: Array<{ keyId: string; kinds: unknown }> = [];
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
      claim: async (keyId, kinds) => {
        claims.push({ keyId, kinds });
        return { ok: true, value: { claimed: false } };
      },
      heartbeat: async () => ({ ok: false, code: "lease_expired" }),
      release: async () => ({ ok: true, value: TASK }),
      complete: async () => ({ ok: true, value: { alreadyRecorded: false, task: TASK } }),
      answerBlocked: async () => ({ ok: false, code: "not_blocked" }),
    },
  };
  return { ports, events, claims };
}
