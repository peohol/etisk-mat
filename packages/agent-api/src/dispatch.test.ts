import { describe, expect, it } from "vitest";
import type { AgentRole, AgentTask, Ingredient, Recipe } from "@etisk-mat/domain";
import { hashAgentKey, parseBearer, generateAgentKey } from "./auth";
import { describeActions, dispatch, httpStatusFor } from "./dispatch";
import { normalizeSearchText } from "./actions";
import type { AgentApiPorts, Caller } from "./ports";

const KEYS: Record<string, Caller> = {
  [hashAgentKey("nokkel-les-0000000000000")]: { keyId: "k-les", role: "les", label: "les" },
  [hashAgentKey("nokkel-kunnskap-000000000")]: {
    keyId: "k-kun",
    role: "kunnskap",
    label: "tråd A",
  },
  [hashAgentKey("nokkel-koordinator-000000")]: {
    keyId: "k-koo",
    role: "koordinator",
    label: "koord",
  },
};
const KEY_FOR: Record<AgentRole | "ukjent", string> = {
  les: "nokkel-les-0000000000000",
  kunnskap: "nokkel-kunnskap-000000000",
  koordinator: "nokkel-koordinator-000000",
  kontroll: "nokkel-finnes-ikke-00000",
  ukjent: "nokkel-finnes-ikke-00000",
};

const TASK: AgentTask = {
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
    },
  };
  return { ports, events, claims };
}

describe("dispatch – autentisering og handlingsliste", () => {
  it("avviser manglende og ukjent nøkkel uten å logge nøkkelen", async () => {
    const { ports, events } = fakePorts();
    expect(await dispatch(ports, null, { action: "overview" })).toMatchObject({
      code: "unauthorized",
    });
    expect(await dispatch(ports, KEY_FOR.ukjent, { action: "overview" })).toMatchObject({
      code: "unauthorized",
    });
    expect(events).toEqual([]);
  });

  it("avviser ukjente toppnivåfelt og ukjente handlinger", async () => {
    const { ports } = fakePorts();
    expect(
      await dispatch(ports, KEY_FOR.les, { action: "overview", role: "koordinator" }),
    ).toMatchObject({
      code: "invalid_request",
    });
    expect(await dispatch(ports, KEY_FOR.les, { action: "drop_table" })).toMatchObject({
      code: "unknown_action",
    });
  });

  it("rollen følger nøkkelen: les kan ikke ta oppgaver, kunnskap kan ikke opprette dem", async () => {
    const { ports, events, claims } = fakePorts();
    expect(await dispatch(ports, KEY_FOR.les, { action: "claim_task" })).toMatchObject({
      code: "forbidden",
    });
    expect(
      await dispatch(ports, KEY_FOR.kunnskap, {
        action: "enqueue_task",
        input: { kind: "fill_gap", subjectType: "ingredient", subjectId: "x" },
      }),
    ).toMatchObject({ code: "forbidden" });
    expect(claims).toEqual([]);
    expect(events.map((event) => event.detail.code)).toEqual(["forbidden", "forbidden"]);
  });

  it("strengt skjema: ukjente felt i input avvises", async () => {
    const { ports } = fakePorts();
    const result = await dispatch(ports, KEY_FOR.kunnskap, {
      action: "search",
      input: { query: "feta", sql: "select 1" },
    });
    expect(result).toMatchObject({ code: "invalid_input" });
  });

  it("claim sender nøkkelens id, aldri en id fra forespørselen", async () => {
    const { ports, claims } = fakePorts();
    await dispatch(ports, KEY_FOR.kunnskap, {
      action: "claim_task",
      input: { kinds: ["fill_gap"] },
    });
    expect(claims).toEqual([{ keyId: "k-kun", kinds: ["fill_gap"] }]);
  });

  it("køavvisninger blir forklarende tilstand med 409", async () => {
    const { ports } = fakePorts();
    const result = await dispatch(ports, KEY_FOR.kunnskap, {
      action: "heartbeat_task",
      input: { taskId: TASK.id, claimToken: TASK.id },
    });
    expect(result).toMatchObject({ ok: false, code: "lease_expired" });
    expect(httpStatusFor(result)).toBe(409);
  });

  it("interne felt (håndtaket i resultatet) sendes aldri ut", async () => {
    const { ports } = fakePorts();
    const result = await dispatch(ports, KEY_FOR.les, {
      action: "get_task",
      input: { taskId: TASK.id },
    });
    expect(result.ok).toBe(true);
    expect(JSON.stringify(result)).not.toContain("_claim_token");
  });

  it("håndtaket for et aktivt uttak vises bare til den som har uttaket", async () => {
    const { ports } = fakePorts();
    const claimedTask: AgentTask = {
      ...TASK,
      status: "claimed",
      claimToken: "2c2f6a9e-2c1d-4c4e-9f5a-0e7c1f2a3b4c",
      claimedBy: "k-kun",
      leaseExpiresAt: "2026-12-08T15:20:00.000Z",
      result: null,
      completedAt: null,
    };
    ports.queue.list = async () => [claimedTask];
    ports.queue.get = async () => claimedTask;
    const owner = await dispatch(ports, KEY_FOR.kunnskap, {
      action: "get_task",
      input: { taskId: TASK.id },
    });
    expect(owner).toMatchObject({ ok: true, data: { claimToken: claimedTask.claimToken } });
    const other = await dispatch(ports, KEY_FOR.les, { action: "list_tasks" });
    expect(other).toMatchObject({ ok: true, data: [{ claimToken: null, claimedBy: "k-kun" }] });
    const coordinator = await dispatch(ports, KEY_FOR.koordinator, {
      action: "get_task",
      input: { taskId: TASK.id },
    });
    expect(coordinator).toMatchObject({ ok: true, data: { claimToken: null } });
  });

  it("describe viser bare handlingene rollen har, med JSON-skjema", async () => {
    const { ports } = fakePorts();
    const result = await dispatch(ports, KEY_FOR.les, { action: "describe" });
    expect(result.ok).toBe(true);
    const names = (result.ok ? (result.data as Array<{ name: string }>) : []).map((a) => a.name);
    expect(names).toContain("search");
    expect(names).not.toContain("claim_task");
    expect(describeActions().find((a) => a.name === "search")?.input).toMatchObject({
      type: "object",
    });
  });
});

describe("lesehandlinger", () => {
  it("search finner ingrediens via alias og oppskrift via tittel, uavhengig av store bokstaver", async () => {
    const { ports } = fakePorts();
    const ingredient = await dispatch(ports, KEY_FOR.les, {
      action: "search",
      input: { query: "HAVREFLAK" },
    });
    expect(ingredient).toMatchObject({
      ok: true,
      data: { ingredients: [{ id: "i2", aliases: ["Havreflak"] }], recipes: [] },
    });
    const recipe = await dispatch(ports, KEY_FOR.les, {
      action: "search",
      input: { query: "vannmelon" },
    });
    expect(recipe).toMatchObject({ ok: true, data: { recipes: [{ slug: "gresk-salat" }] } });
  });

  it("get_ingredient gir not_found med hint når slug ikke finnes", async () => {
    const { ports } = fakePorts();
    expect(
      await dispatch(ports, KEY_FOR.les, {
        action: "get_ingredient",
        input: { ingredient: "finnes-ikke" },
      }),
    ).toMatchObject({ ok: false, code: "not_found" });
  });

  it("lesekall logges som hendelser", async () => {
    const { ports, events } = fakePorts();
    await dispatch(ports, KEY_FOR.les, { action: "overview" });
    expect(events).toEqual([
      { keyId: "k-les", taskId: null, action: "overview", outcome: "ok", detail: {} },
    ]);
  });
});

describe("hjelpere", () => {
  it("parseBearer godtar bare Bearer med rimelig lengde", () => {
    expect(parseBearer("Bearer nokkel-les-0000000000000")).toBe("nokkel-les-0000000000000");
    expect(parseBearer("Basic abc")).toBeNull();
    expect(parseBearer("Bearer kort")).toBeNull();
    expect(parseBearer(null)).toBeNull();
  });

  it("generateAgentKey gir unike nøkler, og hash er 64 hex-tegn", () => {
    const a = generateAgentKey();
    expect(a).not.toBe(generateAgentKey());
    expect(hashAgentKey(a)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("normalizeSearchText normaliserer store bokstaver og mellomrom, men beholder æøå", () => {
    expect(normalizeSearchText("  Rødløk   ØKOLOGISK ")).toBe("rødløk økologisk");
  });
});

describe("utstedelse av nøkkel", () => {
  it("SQL-en inneholder bare hashen og escaper navnet", async () => {
    const { keyRegistrationSql } = await import("./issueKey");
    const sql = keyRegistrationSql("Peders 'tråd'", "kunnskap", "a".repeat(64));
    expect(sql).toContain("'Peders ''tråd'''");
    expect(sql).toContain(`'${"a".repeat(64)}'`);
  });
});
