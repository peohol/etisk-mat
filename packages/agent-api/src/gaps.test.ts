import { describe, expect, it } from "vitest";
import type { AgentTask } from "@etisk-mat/domain";
import { dispatch } from "./dispatch";
import { fakePorts, TASK } from "./testPorts";
import type { EnqueueInput, GapPort, OpenGap } from "./ports";

const KUNNSKAP = "nokkel-kunnskap-000000000";
const KOORDINATOR = "nokkel-koordinator-000000";
const LESER = "nokkel-les-0000000000000";
const TOKEN = "5d2f0c1a-7b3e-4f6a-9c8d-1e2f3a4b5c6d";

const GAPS: OpenGap[] = [
  {
    ingredientId: "ing-and",
    slug: "andebryst",
    name: "Andebryst",
    category: "kjøtt",
    dimension: "welfare",
    hint: null,
  },
  {
    ingredientId: "ing-ingefaer",
    slug: "ingefaer",
    name: "Ingefær",
    category: "grønnsak",
    dimension: "environment",
    hint: { comment: "Bruk rotgrønnsaker", sourceUrl: null },
  },
  {
    ingredientId: "ing-ingefaer",
    slug: "ingefaer",
    name: "Ingefær",
    category: "grønnsak",
    dimension: "price",
    hint: null,
  },
];

const FILL_TASK: AgentTask = {
  ...TASK,
  subjectId: "ing-ingefaer",
  subjectDetail: "environment",
  status: "claimed",
  claimToken: TOKEN,
  claimedBy: "k-kun",
  result: null,
  completedAt: null,
};

function gapPorts(options: { heartbeatOk?: boolean } = {}) {
  const base = fakePorts();
  const fills: Array<Parameters<GapPort["fillGap"]>[0]> = [];
  const enqueued: EnqueueInput[] = [];
  const completed: Array<Record<string, unknown>> = [];
  const ports = {
    ...base.ports,
    gaps: {
      listOpenGaps: async () => GAPS,
      fillGap: async (input: Parameters<GapPort["fillGap"]>[0]) => {
        fills.push(input);
        return { ok: true as const, stored: 5, summary: "lagret" };
      },
    },
    queue: {
      ...base.ports.queue,
      get: async (id: string) => (id === FILL_TASK.id ? FILL_TASK : null),
      heartbeat: async () =>
        options.heartbeatOk === false
          ? { ok: false as const, code: "stale_claim" as const }
          : { ok: true as const, value: FILL_TASK },
      complete: async (
        _key: string,
        _id: string,
        _token: string,
        result: Record<string, unknown>,
      ) => {
        completed.push(result);
        return { ok: true as const, value: { alreadyRecorded: false, task: FILL_TASK } };
      },
      enqueue: async (input: EnqueueInput) => {
        enqueued.push(input);
        return { created: true, task: { ...TASK, id: "c0ffee00-0000-4000-8000-000000000000" } };
      },
    },
  };
  return { ports, fills, enqueued, completed };
}

describe("fyll hull via agent-API-et", () => {
  it("list_gaps viser alle hull og sier hvilke agenten kan fylle", async () => {
    const { ports } = gapPorts();
    const result = await dispatch(ports, LESER, { action: "list_gaps" });
    expect(result).toMatchObject({ ok: true, data: { total: 3 } });
    const gaps = (result as { data: { gaps: Array<{ dimension: string; agentCanFill: boolean }> } })
      .data.gaps;
    expect(gaps.map((gap) => [gap.dimension, gap.agentCanFill])).toEqual([
      ["welfare", true],
      ["environment", true],
      ["price", false],
    ]);
  });

  it("uten hull-port svarer handlingene unavailable", async () => {
    const { ports } = fakePorts();
    expect(await dispatch(ports, LESER, { action: "list_gaps" })).toMatchObject({
      code: "unavailable",
    });
  });

  it("gap_options gir lovlige valg og kodens forslag", async () => {
    const { ports } = gapPorts();
    const result = await dispatch(ports, LESER, {
      action: "gap_options",
      input: { dimension: "welfare" },
    });
    expect((result as { data: { options: string[] } }).data.options).toContain("and");
    const env = await dispatch(ports, LESER, {
      action: "gap_options",
      input: { dimension: "environment", ingredientName: "Ost", category: "meieri" },
    });
    expect((env as { data: { suggested: string | null } }).data.suggested).toBe("Cheese");
  });

  it("enqueue_gap_tasks legger bare fyllbare hull i køen, med hint prioritert (kun koordinator)", async () => {
    const { ports, enqueued } = gapPorts();
    expect(await dispatch(ports, KUNNSKAP, { action: "enqueue_gap_tasks" })).toMatchObject({
      code: "forbidden",
    });
    const result = await dispatch(ports, KOORDINATOR, { action: "enqueue_gap_tasks" });
    expect(result).toMatchObject({ ok: true, data: { considered: 2, created: 2 } });
    expect(enqueued.map((task) => [task.subjectId, task.subjectDetail, task.priority])).toEqual([
      ["ing-and", "welfare", 0],
      ["ing-ingefaer", "environment", 10],
    ]);
  });

  it("fill_gap bekrefter uttaket, lagrer, leverer og bestiller uavhengig kontroll", async () => {
    const { ports, fills, enqueued, completed } = gapPorts();
    const result = await dispatch(ports, KUNNSKAP, {
      action: "fill_gap",
      input: {
        taskId: FILL_TASK.id,
        claimToken: TOKEN,
        lookupKey: "Root Vegetables",
        rationale: "Ingefær er en rotstokk; nærmeste kategori i snapshotet.",
      },
    });
    expect(result).toMatchObject({ ok: true, data: { stored: 5, completed: true } });
    expect(fills).toEqual([
      expect.objectContaining({ ingredientId: "ing-ingefaer", dimension: "environment" }),
    ]);
    expect(completed[0]).toMatchObject({ fill: { lookupKey: "Root Vegetables" } });
    expect(enqueued).toEqual([
      expect.objectContaining({ kind: "quality_check", subjectDetail: "environment" }),
    ]);
  });

  it("fill_gap avviser ukjent oppslag og andres uttak uten å skrive", async () => {
    const unknown = gapPorts();
    expect(
      await dispatch(unknown.ports, KUNNSKAP, {
        action: "fill_gap",
        input: {
          taskId: FILL_TASK.id,
          claimToken: TOKEN,
          lookupKey: "Ingefær fra Peru",
          rationale: "Dette er en begrunnelse.",
        },
      }),
    ).toMatchObject({ code: "invalid_lookup" });
    expect(unknown.fills).toEqual([]);

    const stale = gapPorts({ heartbeatOk: false });
    expect(
      await dispatch(stale.ports, KUNNSKAP, {
        action: "fill_gap",
        input: {
          taskId: FILL_TASK.id,
          claimToken: TOKEN,
          lookupKey: "Root Vegetables",
          rationale: "Dette er en begrunnelse.",
        },
      }),
    ).toMatchObject({ code: "stale_claim" });
    expect(stale.fills).toEqual([]);
  });
});
