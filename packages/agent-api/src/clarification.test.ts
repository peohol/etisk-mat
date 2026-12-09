import { describe, expect, it } from "vitest";
import type { AgentTask, Clarification } from "@etisk-mat/domain";
import type { ClarificationPort } from "./clarification";
import { dispatch } from "./dispatch";
import { fakePorts, KEY_FOR, TASK } from "./testPorts";

const BLOCKED: AgentTask = {
  ...TASK,
  id: "2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f",
  status: "blocked",
  blockedReason: "rejected_by_review",
  lastNote: "Ingefær er et krydder.",
  payload: {
    name: "Ingefær",
    slug: "ingefaer",
    rejected: { lookupKey: "Root Vegetables", reason: "Ingefær er et krydder." },
  },
  result: null,
  completedAt: null,
};

function clarificationPorts() {
  const base = fakePorts();
  const lists: unknown[] = [];
  const answers: Array<{ keyId: string; taskId: string; answer: string }> = [];
  const ports = {
    ...base.ports,
    queue: {
      ...base.ports.queue,
      list: async (filter: unknown) => {
        lists.push(filter);
        return [BLOCKED];
      },
      answerBlocked: async (keyId: string, taskId: string, answer: string) => {
        answers.push({ keyId, taskId, answer });
        return {
          ok: true as const,
          value: { ...BLOCKED, status: "pending" as const, blockedReason: null, attempts: 0 },
        };
      },
    },
  };
  return { ports, lists, answers, events: base.events };
}

describe("avklaringskøen", () => {
  it("list_blocked_tasks viser bare blokkerte oppgaver med forklaring og underkjenning", async () => {
    const { ports, lists } = clarificationPorts();
    const result = await dispatch(ports, KEY_FOR.koordinator, {
      action: "list_blocked_tasks",
      input: { kinds: ["fill_gap"] },
    });
    expect(lists).toEqual([{ statuses: ["blocked"], kinds: ["fill_gap"], limit: 50 }]);
    expect(result).toMatchObject({
      ok: true,
      data: {
        count: 1,
        tasks: [
          {
            id: BLOCKED.id,
            name: "Ingefær",
            blockedReason: "rejected_by_review",
            why: expect.stringContaining("Kontrolløren"),
            rejected: { lookupKey: "Root Vegetables", reason: "Ingefær er et krydder." },
          },
        ],
      },
    });
  });

  it("answer_blocked_task er bare for koordinatoren og sender svaret til køen", async () => {
    const { ports, answers } = clarificationPorts();
    const input = { taskId: BLOCKED.id, answer: "Bruk krydderkategorien, ikke rotgrønnsaker." };
    for (const role of ["les", "kunnskap", "kontroll"] as const) {
      expect(
        await dispatch(ports, KEY_FOR[role], { action: "answer_blocked_task", input }),
      ).toMatchObject({ ok: false, code: "forbidden" });
    }
    expect(answers).toEqual([]);
    expect(
      await dispatch(ports, KEY_FOR.koordinator, { action: "answer_blocked_task", input }),
    ).toMatchObject({ ok: true, data: { id: BLOCKED.id, status: "pending" } });
    expect(answers).toEqual([{ keyId: "k-koo", taskId: BLOCKED.id, answer: input.answer }]);
  });

  it("answer_blocked_task forklarer når oppgaven ikke er blokkert lenger", async () => {
    const { ports } = fakePorts();
    expect(
      await dispatch(ports, KEY_FOR.koordinator, {
        action: "answer_blocked_task",
        input: { taskId: BLOCKED.id, answer: "Bruk krydderkategorien." },
      }),
    ).toMatchObject({
      ok: false,
      code: "not_blocked",
      message: expect.stringContaining("ikke blokkert"),
    });
  });
});

const QUESTION_ID = "6f1c1e4a-1d2b-4c3d-8e9f-0a1b2c3d4e5f";

function clarification(overrides: Partial<Clarification> = {}): Clarification {
  return {
    id: QUESTION_ID,
    status: "open",
    title: "Hvilken tetthet skal fetaost ha?",
    question: "Vi finner ingen godkjent kilde for tettheten.",
    background: "Søkt i Matvaretabellen.",
    recommendation: "Bruk vann som tilnærming.",
    options: [
      { label: "Som vann", consequence: "Regnes som 1 g per ml." },
      { label: "Vent", consequence: "Hullet står åpent." },
    ],
    recommendedOption: 0,
    scope: { ingredients: ["feta"], dimensions: ["price"] },
    taskIds: [BLOCKED.id],
    raisedBy: "koord",
    raisedAt: "2026-12-09T14:00:00.000Z",
    answer: null,
    chosenOption: null,
    decidedBy: null,
    decidedAt: null,
    closedNote: null,
    closedAt: null,
    updatedAt: "2026-12-09T14:00:00.000Z",
    ...overrides,
  };
}

const DECIDED = clarification({
  status: "decided",
  answer: "Som vann: Regnes som 1 g per ml.",
  chosenOption: 0,
  decidedBy: "Peder",
  decidedAt: "2026-12-09T14:10:00.000Z",
});

/** Falsk avklaringsport i minnet: lister etter status og husker kallene. */
function withClarifications(items: Clarification[]) {
  const base = clarificationPorts();
  const calls: Array<{ method: string; keyId: string | null; input: unknown }> = [];
  const port: ClarificationPort = {
    list: async ({ statuses, limit, offset = 0 }) =>
      items.filter((item) => statuses.includes(item.status)).slice(offset, offset + limit),
    get: async (id) => items.find((item) => item.id === id) ?? null,
    raise: async (keyId, input) => {
      calls.push({ method: "raise", keyId, input });
      return { ok: true, value: { created: true, clarification: clarification() } };
    },
    decide: async (keyId, input) => {
      calls.push({ method: "decide", keyId, input });
      return { ok: true, value: { clarification: DECIDED, unblockedTaskIds: [BLOCKED.id] } };
    },
    close: async (keyId, id, note) => {
      calls.push({ method: "close", keyId, input: { id, note } });
      return { ok: true, value: { ...DECIDED, status: "retired" } };
    },
  };
  return { ports: { ...base.ports, clarifications: port }, calls };
}

const RAISE_INPUT = {
  title: "Hvilken tetthet skal fetaost ha?",
  question: "Vi finner ingen godkjent kilde for tettheten.",
  options: [
    { label: "Som vann", consequence: "Regnes som 1 g per ml." },
    { label: "Vent", consequence: "Hullet står åpent." },
  ],
  recommendedOption: 0,
  scope: { ingredients: ["feta"], dimensions: ["price"] },
  taskIds: [BLOCKED.id],
};

describe("avklaringskøen del 2: spørsmål til repo-eier og regler", () => {
  it("list_blocked_tasks viser hvilket åpent spørsmål en oppgave venter på", async () => {
    const { ports } = withClarifications([clarification()]);
    const result = await dispatch(ports, KEY_FOR.koordinator, { action: "list_blocked_tasks" });
    expect(result).toMatchObject({
      ok: true,
      data: { tasks: [{ id: BLOCKED.id, waitingOn: { clarificationId: QUESTION_ID } }] },
    });
  });

  it("raise_clarification: koordinator og kontroll kan spørre, og virkeområdet må avgrenses", async () => {
    const { ports, calls } = withClarifications([]);
    for (const role of ["les", "kunnskap"] as const) {
      expect(
        await dispatch(ports, KEY_FOR[role], { action: "raise_clarification", input: RAISE_INPUT }),
      ).toMatchObject({ ok: false, code: "forbidden" });
    }
    expect(
      await dispatch(ports, KEY_FOR.kontroll, {
        action: "raise_clarification",
        input: { ...RAISE_INPUT, scope: {} },
      }),
    ).toMatchObject({ ok: false, code: "invalid_input" });
    expect(
      await dispatch(ports, KEY_FOR.kontroll, {
        action: "raise_clarification",
        input: { ...RAISE_INPUT, recommendedOption: 3 },
      }),
    ).toMatchObject({ ok: false, code: "invalid_input" });
    expect(
      await dispatch(ports, KEY_FOR.kontroll, {
        action: "raise_clarification",
        input: RAISE_INPUT,
      }),
    ).toMatchObject({ ok: true, data: { created: true, clarification: { id: QUESTION_ID } } });
    expect(calls).toMatchObject([{ method: "raise", keyId: "k-kon" }]);
  });

  it("decide_clarification lager regelteksten av valgt svar og merknad (kun koordinator)", async () => {
    const { ports, calls } = withClarifications([clarification()]);
    const input = {
      clarificationId: QUESTION_ID,
      chosenOption: 0,
      comment: "Gjelder til vi finner en kilde.",
      decidedBy: "Peder i Dev-prosjektet",
    };
    expect(
      await dispatch(ports, KEY_FOR.kontroll, { action: "decide_clarification", input }),
    ).toMatchObject({ ok: false, code: "forbidden" });
    expect(
      await dispatch(ports, KEY_FOR.koordinator, {
        action: "decide_clarification",
        input: { ...input, chosenOption: 3 },
      }),
    ).toMatchObject({ ok: false, code: "invalid_option" });
    expect(
      await dispatch(ports, KEY_FOR.koordinator, {
        action: "decide_clarification",
        input: { ...input, chosenOption: null, comment: "" },
      }),
    ).toMatchObject({ ok: false, code: "invalid_input" });
    expect(
      await dispatch(ports, KEY_FOR.koordinator, {
        action: "decide_clarification",
        input: { ...input, scope: { dimensions: ["price"] } },
      }),
    ).toMatchObject({ ok: false, code: "scope_wider" });
    expect(
      await dispatch(ports, KEY_FOR.koordinator, {
        action: "decide_clarification",
        input: { ...input, comment: "x".repeat(1401) },
      }),
    ).toMatchObject({ ok: false, code: "invalid_input" });
    expect(
      await dispatch(ports, KEY_FOR.koordinator, { action: "decide_clarification", input }),
    ).toMatchObject({ ok: true, data: { unblockedTaskIds: [BLOCKED.id] } });
    expect(calls).toEqual([
      {
        method: "decide",
        keyId: "k-koo",
        input: {
          id: QUESTION_ID,
          answer: "Som vann: Regnes som 1 g per ml. Merknad: Gjelder til vi finner en kilde.",
          chosenOption: 0,
          decidedBy: "Peder i Dev-prosjektet",
          scope: undefined,
        },
      },
    ]);
  });

  it("gjeldende regler følger med oppgaven og ingrediensen de gjelder for", async () => {
    const other = clarification({
      ...DECIDED,
      id: "7a2d2f5b-2e3c-4d4e-9fa0-1b2c3d4e5f60",
      scope: { ingredients: ["havregryn"] },
    });
    // Mange eldre regler foran: regelen som treffer, ligger utenfor første side og må likevel komme med.
    const filler = Array.from({ length: 450 }, (_, index) =>
      clarification({
        ...DECIDED,
        id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
        scope: { ingredients: ["noe-annet"] },
      }),
    );
    const { ports } = withClarifications([
      ...filler,
      DECIDED,
      other,
      clarification({ id: BLOCKED.id }),
    ]);
    // TASK gjelder ing-feta/pris; ingrediensen finnes som i1/feta, så slug-regelen treffer via innholdet.
    const task = { ...TASK, subjectId: "i1", subjectDetail: "price" };
    const taskPorts = {
      ...ports,
      queue: { ...ports.queue, get: async () => task },
    };
    const fetched = await dispatch(taskPorts, KEY_FOR.kunnskap, {
      action: "get_task",
      input: { taskId: TASK.id },
    });
    expect(fetched).toMatchObject({
      ok: true,
      data: { id: TASK.id, rules: [{ id: QUESTION_ID, rule: DECIDED.answer }] },
    });
    expect((fetched as { data: { rules: unknown[] } }).data.rules).toHaveLength(1);

    const nutrition = await dispatch(
      {
        ...taskPorts,
        queue: { ...taskPorts.queue, get: async () => ({ ...task, subjectDetail: "nutrition" }) },
      },
      KEY_FOR.kunnskap,
      { action: "get_task", input: { taskId: TASK.id } },
    );
    expect(nutrition).toMatchObject({ ok: true, data: { rules: [] } });

    const ingredient = await dispatch(ports, KEY_FOR.kunnskap, {
      action: "get_ingredient",
      input: { ingredient: "havregryn" },
    });
    expect(ingredient).toMatchObject({ ok: true, data: { rules: [{ id: other.id }] } });

    const listed = await dispatch(ports, KEY_FOR.kunnskap, {
      action: "list_clarifications",
      input: { statuses: ["decided"], ingredient: "i1" },
    });
    expect(listed).toMatchObject({
      ok: true,
      data: { count: 1, clarifications: [{ id: QUESTION_ID, rule: DECIDED.answer }] },
    });
  });

  it("feiler regeloppslaget, beholder agenten likevel oppgaven den tok ut", async () => {
    const { ports } = withClarifications([DECIDED]);
    const broken = {
      ...ports,
      clarifications: {
        ...ports.clarifications,
        list: async () => {
          throw new Error("tabellen finnes ikke");
        },
      },
      queue: {
        ...ports.queue,
        claim: async () => ({
          ok: true as const,
          value: { claimed: true, task: { ...TASK, status: "claimed" as const } },
        }),
      },
    };
    expect(await dispatch(broken, KEY_FOR.kunnskap, { action: "claim_task" })).toMatchObject({
      ok: true,
      data: { claimed: true, task: { id: TASK.id }, rules: [], rulesUnavailable: true },
    });
    expect(
      await dispatch(broken, KEY_FOR.kunnskap, {
        action: "get_ingredient",
        input: { ingredient: "feta" },
      }),
    ).toMatchObject({ ok: true, data: { rules: [], rulesUnavailable: true } });
  });

  it("uten avklaringsport: handlingene svarer unavailable, og oppslag får tomme regler", async () => {
    const { ports } = clarificationPorts();
    expect(
      await dispatch(ports, KEY_FOR.koordinator, { action: "list_clarifications" }),
    ).toMatchObject({ ok: false, code: "unavailable" });
    expect(
      await dispatch(ports, KEY_FOR.kunnskap, {
        action: "get_ingredient",
        input: { ingredient: "feta" },
      }),
    ).toMatchObject({ ok: true, data: { rules: [] } });
  });
});
