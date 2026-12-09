import { describe, expect, it } from "vitest";
import type { AgentTask } from "@etisk-mat/domain";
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
