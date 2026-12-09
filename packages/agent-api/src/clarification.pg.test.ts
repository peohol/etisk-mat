// Integrasjonstest av avklaringskøen del 2 (ADR 0182) mot en EPHEMERAL Postgres med det ekte skjemaet
// (alle migrasjonene): spørsmål til repo-eier, svar som blir regel, og blokkerte oppgaver som settes i gang.
//
// Kjøres KUN når DATABASE_URL er satt (CI-jobben `supabase-import`, uten filparallellitet).

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { applyMigrations, createPgPool, type PgPool } from "@etisk-mat/repository/testing";
import { hashAgentKey } from "./auth";
import { createQueuePort, type QueueRpc } from "./supabase";
import { createClarificationPort } from "./clarificationSupabase";
import type { ClarificationPort, RaiseClarificationInput } from "./clarification";
import type { QueuePort } from "./ports";

const DATABASE_URL = process.env.DATABASE_URL;

const QUESTION: RaiseClarificationInput = {
  title: "Hvilken tetthet skal vaniljeekstrakt ha?",
  question: "Vi finner ingen godkjent kilde for tettheten til vaniljeekstrakt.",
  background: "Søkt i Matvaretabellen og FAO uten treff.",
  recommendation: "Bruk tettheten til vann som tilnærming.",
  options: [
    { label: "Som vann", consequence: "Vaniljeekstrakt regnes som 1 g per ml." },
    { label: "Vent", consequence: "Hullet står åpent til en kilde finnes." },
  ],
  recommendedOption: 0,
  scope: { ingredients: ["vaniljeekstrakt"], dimensions: ["price"] },
  taskIds: [],
};

describe.skipIf(!DATABASE_URL)("avklaringskø del 2 mot ephemeral Postgres", () => {
  let pool: PgPool;
  let queue: QueuePort;
  let clarifications: ClarificationPort;
  let worker: string;
  let reader: string;
  let controller: string;
  let coordinator: string;

  async function addKey(label: string, role: string): Promise<string> {
    const { rows } = await pool.query<{ id: string }>(
      "insert into agent_keys (label, role, key_hash) values ($1, $2, $3) returning id",
      [label, role, hashAgentKey(`${label}-nokkel-for-test`)],
    );
    return rows[0]!.id;
  }

  async function blockedTask(subjectId: string): Promise<string> {
    const { task } = await queue.enqueue({
      kind: "fill_gap",
      subjectType: "ingredient",
      subjectId,
      subjectDetail: "price",
      payload: {},
      priority: 0,
      createdBy: "test",
      blocked: { reason: "needs_clarification", note: "Mangler tetthet." },
    });
    return task.id;
  }

  async function reset() {
    await pool.query(
      "truncate table agent_clarifications, agent_task_events, agent_tasks, agent_keys cascade",
    );
  }

  beforeAll(async () => {
    pool = createPgPool(DATABASE_URL as string);
    await applyMigrations(pool);
    const rpc: QueueRpc = async (fn, args) => {
      const names = Object.keys(args);
      const params = names.map((name, index) => `${name} => $${index + 1}`).join(", ");
      const { rows } = await pool.query<{ result: unknown }>(
        `select ${fn}(${params}) as result`,
        // `pg` sender JS-lister som Postgres-lister; lister av objekter skal være jsonb (som i Supabase).
        names.map((name) => {
          const value = args[name];
          return Array.isArray(value) && value.some((item) => typeof item === "object")
            ? JSON.stringify(value)
            : value;
        }),
      );
      return rows[0]!.result;
    };
    queue = createQueuePort(rpc, {
      counts: async () => [],
      list: async () => [],
      get: async () => null,
    });
    clarifications = createClarificationPort(rpc, async ({ statuses, id, limit, offset = 0 }) => {
      const { rows } = await pool.query<Record<string, unknown>>(
        `select * from agent_clarifications
         where ($1::text[] is null or status = any($1)) and ($2::uuid is null or id = $2)
         order by updated_at desc, id limit $3 offset $4`,
        [statuses ?? null, id ?? null, limit, offset],
      );
      return rows;
    });
  }, 60_000);

  afterAll(async () => {
    await reset();
    await pool.end();
  });

  beforeEach(async () => {
    await reset();
    worker = await addKey("tråd A", "kunnskap");
    reader = await addKey("leser", "les");
    controller = await addKey("kontrollør", "kontroll");
    coordinator = await addKey("koordinator", "koordinator");
  });

  it("bare koordinator og kontroll kan spørre; ukjente oppgaver avvises", async () => {
    for (const key of [worker, reader]) {
      expect(await clarifications.raise(key, QUESTION)).toEqual({ ok: false, code: "forbidden" });
    }
    expect(
      await clarifications.raise(controller, {
        ...QUESTION,
        taskIds: ["00000000-0000-4000-8000-000000000000"],
      }),
    ).toEqual({ ok: false, code: "unknown_task" });
    expect(await clarifications.raise(controller, QUESTION)).toMatchObject({
      ok: true,
      value: { created: true, clarification: { status: "open", raisedBy: "kontrollør" } },
    });
  });

  it("samme åpne spørsmål samler oppgavene; svaret blir regel og setter ventende oppgaver i gang", async () => {
    const first = await blockedTask("ing-vanilje");
    const second = await blockedTask("vaniljeekstrakt");
    const a = await clarifications.raise(coordinator, { ...QUESTION, taskIds: [first] });
    const b = await clarifications.raise(controller, {
      ...QUESTION,
      title: "  hvilken TETTHET skal vaniljeekstrakt ha? ",
      taskIds: [second, first],
    });
    if (!a.ok || !b.ok) throw new Error("forventet spørsmål");
    expect(b.value.created).toBe(false);
    expect(b.value.clarification.id).toBe(a.value.clarification.id);
    expect([...b.value.clarification.taskIds].sort()).toEqual([first, second].sort());
    const id = a.value.clarification.id;

    // Én oppgave er alt besvart for seg: den røres ikke av regelen.
    await queue.answerBlocked(coordinator, second, "Besvart separat.");

    const answer = "Som vann: Vaniljeekstrakt regnes som 1 g per ml.";
    expect(
      await clarifications.decide(controller, { id, answer, chosenOption: 0, decidedBy: "Peder" }),
    ).toEqual({ ok: false, code: "forbidden" });
    expect(
      await clarifications.decide(coordinator, { id, answer, chosenOption: 2, decidedBy: "Peder" }),
    ).toEqual({ ok: false, code: "invalid_option" });

    const decided = await clarifications.decide(coordinator, {
      id,
      answer,
      chosenOption: 0,
      decidedBy: "Peder i Dev-prosjektet",
    });
    expect(decided).toMatchObject({
      ok: true,
      value: {
        unblockedTaskIds: [first],
        clarification: {
          status: "decided",
          answer,
          chosenOption: 0,
          decidedBy: "Peder i Dev-prosjektet",
        },
      },
    });
    const { rows } = await pool.query<{ status: string; attempts: number; payload: unknown }>(
      "select status, attempts, payload from agent_tasks where id = $1",
      [first],
    );
    expect(rows[0]).toMatchObject({
      status: "pending",
      attempts: 0,
      payload: {
        clarifications: [
          {
            answer,
            answeredBy: "Peder i Dev-prosjektet",
            clarificationId: id,
            blockedReason: "needs_clarification",
            blockedNote: "Mangler tetthet.",
          },
        ],
      },
    });
    expect(
      await clarifications.decide(coordinator, {
        id,
        answer: "Igjen.",
        chosenOption: null,
        decidedBy: "Peder",
      }),
    ).toEqual({ ok: false, code: "not_open" });
    // Når det forrige er avgjort, kan et nytt spørsmål med samme tittel stilles.
    expect(await clarifications.raise(coordinator, QUESTION)).toMatchObject({
      ok: true,
      value: { created: true },
    });
  });

  it("appen registrerer svar uten nøkkel; bare koordinatoren trekker og avvikler", async () => {
    const raised = await clarifications.raise(coordinator, QUESTION);
    if (!raised.ok) throw new Error("forventet spørsmål");
    const id = raised.value.clarification.id;
    expect(
      await clarifications.decide(null, {
        id,
        answer: "Vent: Hullet står åpent til en kilde finnes.",
        chosenOption: 1,
        decidedBy: "Administrator i appen",
        scope: { ingredients: ["vaniljeekstrakt"] },
      }),
    ).toMatchObject({
      ok: true,
      value: { clarification: { status: "decided", scope: { ingredients: ["vaniljeekstrakt"] } } },
    });
    expect(await clarifications.close(controller, id, "Gjelder ikke.")).toEqual({
      ok: false,
      code: "forbidden",
    });
    expect(await clarifications.close(coordinator, id, "Kilde funnet.")).toMatchObject({
      ok: true,
      value: { status: "retired", answer: "Vent: Hullet står åpent til en kilde finnes." },
    });
    expect(await clarifications.close(coordinator, id, "Igjen nå.")).toEqual({
      ok: false,
      code: "not_open",
    });

    const open = await clarifications.raise(coordinator, QUESTION);
    if (!open.ok) throw new Error("forventet spørsmål");
    expect(
      await clarifications.close(coordinator, open.value.clarification.id, "Løst av agent."),
    ).toMatchObject({ ok: true, value: { status: "withdrawn", answer: null } });
    expect(await clarifications.list({ statuses: ["decided"], limit: 10 })).toEqual([]);
    expect(await clarifications.get(id)).toMatchObject({ status: "retired" });
  });

  it("databasen avviser virkeområde uten avgrensning og svarvalg utenfor listen", async () => {
    await expect(
      pool.query(
        `insert into agent_clarifications (title, question, options, scope, raised_by)
         values ('Tittel her', 'Et spørsmål her', '[{"label":"a"},{"label":"b"}]', '{}', 'x')`,
      ),
    ).rejects.toThrow(/check constraint/);
    await expect(
      pool.query(
        `insert into agent_clarifications (title, question, options, scope, raised_by, recommended_option)
         values ('Tittel her', 'Et spørsmål her', '[{"label":"a"},{"label":"b"}]', '{"dimensions":["price"]}', 'x', 2)`,
      ),
    ).rejects.toThrow(/check constraint/);
  });
});
