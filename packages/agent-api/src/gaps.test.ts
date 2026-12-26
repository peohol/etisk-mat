import { describe, expect, it } from "vitest";
import type { AgentTask } from "@etisk-mat/domain";
import { dispatch } from "./dispatch";
import { fakePorts, TASK } from "./testPorts";
import type { EnqueueInput, GapPort, OpenGap } from "./ports";

const KUNNSKAP = "nokkel-kunnskap-000000000";
const KOORDINATOR = "nokkel-koordinator-000000";
const LESER = "nokkel-les-0000000000000";
const KONTROLL = "nokkel-kontroll-00000000";
const TOKEN = "5d2f0c1a-7b3e-4f6a-9c8d-1e2f3a4b5c6d";

const GAPS: OpenGap[] = [
  {
    ingredientId: "ing-and",
    slug: "andebryst",
    name: "Andebryst",
    category: "kjøtt",
    dimension: "welfare",
  },
  {
    ingredientId: "ing-ingefaer",
    slug: "ingefaer",
    name: "Ingefær",
    category: "grønnsak",
    dimension: "environment",
  },
  {
    ingredientId: "ing-ingefaer",
    slug: "ingefaer",
    name: "Ingefær",
    category: "grønnsak",
    dimension: "price",
    agentBlockedReason: "Prisoppslag er ikke koblet til (testoppsett).",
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

const REVIEW_TASK: AgentTask = {
  ...FILL_TASK,
  id: "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
  kind: "quality_check",
  claimedBy: "k-kon",
  payload: {
    fillTaskId: FILL_TASK.id,
    lookupKey: "Root Vegetables",
    rationale: "Ingefær er en rotstokk.",
    slug: "ingefaer",
  },
};

const UNKNOWN_ORIGIN_TASK: AgentTask = {
  ...REVIEW_TASK,
  id: "1f2e3d4c-5b6a-4978-8a1b-2c3d4e5f6a7b",
  payload: { fillTaskId: FILL_TASK.id, note: "Hullet var allerede fylt." },
};

function gapPorts(
  options: {
    heartbeatOk?: boolean;
    completeOk?: boolean;
    failEnqueueOnce?: boolean;
    extraGaps?: OpenGap[];
  } = {},
) {
  let enqueueFailures = options.failEnqueueOnce ? 1 : 0;
  let covered = false;
  const active = new Set<string>();
  const base = fakePorts();
  const steps: string[] = [];
  const reverts: Array<Parameters<GapPort["revertFill"]>[0]> = [];
  const fills: Array<Parameters<GapPort["fillGap"]>[0]> = [];
  const enqueued: EnqueueInput[] = [];
  const completed: Array<Record<string, unknown>> = [];
  const ports = {
    ...base.ports,
    gaps: {
      listOpenGaps: async () => [...GAPS, ...(options.extraGaps ?? [])],
      fillGap: async (input: Parameters<GapPort["fillGap"]>[0]) => {
        fills.push(input);
        steps.push("fill");
        if (covered) {
          return { ok: false as const, code: "already_covered" as const, message: "fylt" };
        }
        covered = true;
        return { ok: true as const, stored: 5, summary: "lagret" };
      },
      revertFill: (async (input) => {
        reverts.push(input);
        steps.push("revert");
        return { ok: true as const };
      }) as GapPort["revertFill"],
    },
    queue: {
      ...base.ports.queue,
      get: async (id: string) =>
        [FILL_TASK, REVIEW_TASK, UNKNOWN_ORIGIN_TASK].find((task) => task.id === id) ?? null,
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
        steps.push("complete");
        if (options.completeOk === false)
          return { ok: false as const, code: "lease_expired" as const };
        completed.push(result);
        return { ok: true as const, value: { alreadyRecorded: false, task: FILL_TASK } };
      },
      enqueue: async (input: EnqueueInput) => {
        if (enqueueFailures > 0) {
          enqueueFailures -= 1;
          throw new Error("nettverksfeil");
        }
        enqueued.push(input);
        steps.push(`enqueue:${input.kind}`);
        const key = `${input.kind}:${input.subjectId}:${input.subjectDetail}`;
        const created = !active.has(key);
        active.add(key);
        return {
          created,
          task: {
            ...TASK,
            id: "c0ffee00-0000-4000-8000-000000000000",
            ...(input.blocked ? { status: "blocked" as const } : {}),
          },
        };
      },
    },
  };
  return { ports, fills, enqueued, completed, steps, reverts };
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
    // Hvert valg har tall, så det kan vurderes før det lagres.
    const { options, products } = (
      env as { data: { options: string[]; products: { lookupKey: string; kgCo2ePerKg: number }[] } }
    ).data;
    expect(products.map((product) => product.lookupKey)).toEqual(options);
    expect(products.every((product) => Number.isFinite(product.kgCo2ePerKg))).toBe(true);
  });

  it("AGRIBALYSE-rader søkes med environment_candidates og kan fylle hullet (#683)", async () => {
    const { ports, fills } = gapPorts();
    const found = await dispatch(ports, LESER, {
      action: "environment_candidates",
      input: { query: "maple syrup" },
    });
    const [first] = (found as { data: { candidates: Record<string, unknown>[] } }).data.candidates;
    expect(first).toMatchObject({
      lookupKey: "agb:31034",
      name: "Sirop d'érable",
      kgCo2ePerKg: 2.3,
      lWaterScarcityPerKg: 2500,
    });
    const fill = (extra: Record<string, unknown>) =>
      dispatch(ports, KUNNSKAP, {
        action: "fill_gap",
        input: {
          taskId: FILL_TASK.id,
          claimToken: TOKEN,
          rationale: "Poore & Nemecek har ingen forsvarlig kategori for sirup.",
          ...extra,
        },
      });
    expect(await fill({ lookupKey: "agb:0" })).toMatchObject({ code: "invalid_lookup" });
    // match gjelder bare næring.
    expect(await fill({ lookupKey: "agb:31034", match: "proxy" })).toMatchObject({
      code: "invalid_input",
    });
    expect(fills).toEqual([]);
    expect(await fill({ lookupKey: "agb:31034" })).toMatchObject({ ok: true });
    expect(fills).toEqual([expect.objectContaining({ lookupKey: "agb:31034" })]);
  });

  it("enqueue_gap_tasks legger bare fyllbare hull i køen (kun koordinator)", async () => {
    const { ports, enqueued } = gapPorts();
    expect(await dispatch(ports, KUNNSKAP, { action: "enqueue_gap_tasks" })).toMatchObject({
      code: "forbidden",
    });
    const result = await dispatch(ports, KOORDINATOR, { action: "enqueue_gap_tasks" });
    expect(result).toMatchObject({ ok: true, data: { considered: 2, created: 2 } });
    expect(enqueued.map((task) => [task.subjectId, task.subjectDetail, task.priority])).toEqual([
      ["ing-and", "welfare", 0],
      ["ing-ingefaer", "environment", 0],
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

  it("kontrollen bestilles før levering, også når leveringen feiler", async () => {
    const { ports, steps } = gapPorts({ completeOk: false });
    const result = await dispatch(ports, KUNNSKAP, {
      action: "fill_gap",
      input: {
        taskId: FILL_TASK.id,
        claimToken: TOKEN,
        lookupKey: "Root Vegetables",
        rationale: "Ingefær er en rotstokk; nærmeste kategori i snapshotet.",
      },
    });
    expect(result).toMatchObject({ ok: true, data: { completed: false } });
    expect(steps).toEqual(["fill", "enqueue:quality_check", "complete"]);
  });

  it("review_fill: bare kontrollør; approve leverer uten å endre data", async () => {
    const { ports, reverts, enqueued, completed } = gapPorts();
    const input = {
      taskId: REVIEW_TASK.id,
      claimToken: TOKEN,
      verdict: "approve",
      reason: "Rotgrønnsaker er et rimelig valg.",
    };
    expect(await dispatch(ports, KUNNSKAP, { action: "review_fill", input })).toMatchObject({
      code: "forbidden",
    });
    expect(await dispatch(ports, KONTROLL, { action: "review_fill", input })).toMatchObject({
      ok: true,
      data: { verdict: "approve", requeuedTaskId: null },
    });
    expect(reverts).toEqual([]);
    expect(enqueued).toEqual([]);
    expect(completed[0]).toMatchObject({ review: { verdict: "approve" } });
  });

  it("review_fill reject fjerner fyllingen, legger hullet tilbake med begrunnelsen og leverer", async () => {
    const { ports, reverts, enqueued, steps } = gapPorts();
    const result = await dispatch(ports, KONTROLL, {
      action: "review_fill",
      input: {
        taskId: REVIEW_TASK.id,
        claimToken: TOKEN,
        verdict: "reject",
        reason: "Ingefær er et krydder, ikke en rotgrønnsak.",
      },
    });
    expect(result).toMatchObject({ ok: true, data: { verdict: "reject" } });
    expect(reverts).toEqual([
      {
        ingredientId: "ing-ingefaer",
        dimension: "environment",
        lookupKey: "Root Vegetables",
        rationale: "Ingefær er en rotstokk.",
      },
    ]);
    expect(enqueued).toEqual([
      expect.objectContaining({
        kind: "fill_gap",
        subjectDetail: "environment",
        payload: expect.objectContaining({
          rejected: {
            lookupKey: "Root Vegetables",
            reason: "Ingefær er et krydder, ikke en rotgrønnsak.",
          },
        }),
      }),
    ]);
    expect(steps).toEqual(["revert", "enqueue:fill_gap", "complete"]);
  });

  it("review_fill reject med block fjerner fyllingen og gir en blokkert fill_gap i stedet for ny kø", async () => {
    const { ports, reverts, enqueued, completed, steps } = gapPorts();
    const reason = "Ingefær er et krydder; dette trenger en faglig avklaring.";
    const result = await dispatch(ports, KONTROLL, {
      action: "review_fill",
      input: { taskId: REVIEW_TASK.id, claimToken: TOKEN, verdict: "reject", reason, block: true },
    });
    expect(result).toMatchObject({
      ok: true,
      data: { verdict: "reject", requeuedTaskId: null, blocked: true },
    });
    expect((result as { data: { blockedTaskId: string } }).data.blockedTaskId).toBeTruthy();
    expect(reverts).toHaveLength(1);
    expect(enqueued).toEqual([
      expect.objectContaining({
        kind: "fill_gap",
        subjectDetail: "environment",
        blocked: { reason: "rejected_by_review", note: reason },
        payload: expect.objectContaining({ rejected: { lookupKey: "Root Vegetables", reason } }),
      }),
    ]);
    expect(steps).toEqual(["revert", "enqueue:fill_gap", "complete"]);
    expect(completed[0]).toMatchObject({ review: { verdict: "reject", blocked: true } });
  });

  it("review_fill med block avvises uten endringer når en agent har reservert hullet", async () => {
    const { ports, reverts, enqueued, completed } = gapPorts();
    ports.queue.list = async () => [
      { ...FILL_TASK, status: "claimed" as const, subjectId: "ing-ingefaer" },
    ];
    expect(
      await dispatch(ports, KONTROLL, {
        action: "review_fill",
        input: {
          taskId: REVIEW_TASK.id,
          claimToken: TOKEN,
          verdict: "reject",
          reason: "Ingefær er et krydder; trenger avklaring.",
          block: true,
        },
      }),
    ).toMatchObject({ ok: false, code: "fill_in_progress" });
    expect(reverts).toEqual([]);
    expect(enqueued).toEqual([]);
    expect(completed).toEqual([]);
  });

  it("review_fill med block melder ikke blokkert når køen ga tilbake en oppgave i arbeid", async () => {
    const { ports, completed } = gapPorts();
    ports.queue.list = async () => [];
    ports.queue.enqueue = async () => ({
      created: false,
      task: {
        ...FILL_TASK,
        id: "c0ffee00-0000-4000-8000-000000000001",
        status: "claimed" as const,
      },
    });
    const result = await dispatch(ports, KONTROLL, {
      action: "review_fill",
      input: {
        taskId: REVIEW_TASK.id,
        claimToken: TOKEN,
        verdict: "reject",
        reason: "Ingefær er et krydder; trenger avklaring.",
        block: true,
      },
    });
    expect(result).toMatchObject({
      ok: true,
      data: { requeuedTaskId: "c0ffee00-0000-4000-8000-000000000001" },
    });
    expect((result as { data: Record<string, unknown> }).data.blocked).toBeUndefined();
    expect(completed[0]).toMatchObject({ review: { verdict: "reject" } });
    expect((completed[0] as { review: Record<string, unknown> }).review.blocked).toBeUndefined();
  });

  it("review_fill avviser block sammen med approve, og endrer ingenting", async () => {
    const { ports, reverts, enqueued } = gapPorts();
    expect(
      await dispatch(ports, KONTROLL, {
        action: "review_fill",
        input: {
          taskId: REVIEW_TASK.id,
          claimToken: TOKEN,
          verdict: "approve",
          reason: "Rotgrønnsaker er et rimelig valg.",
          block: true,
        },
      }),
    ).toMatchObject({ ok: false });
    expect(reverts).toEqual([]);
    expect(enqueued).toEqual([]);
  });

  it("review_fill avviser en fill_gap-oppgave", async () => {
    const { ports, reverts } = gapPorts();
    expect(
      await dispatch(ports, KONTROLL, {
        action: "review_fill",
        input: {
          taskId: FILL_TASK.id,
          claimToken: TOKEN,
          verdict: "reject",
          reason: "Feil valg her.",
        },
      }),
    ).toMatchObject({ code: "wrong_task" });
    expect(reverts).toEqual([]);
  });

  it("feiler bestillingen av kontroll, bestilles den ved neste forsøk selv om hullet er fylt", async () => {
    const { ports, enqueued } = gapPorts({ failEnqueueOnce: true });
    const input = {
      taskId: FILL_TASK.id,
      claimToken: TOKEN,
      lookupKey: "Root Vegetables",
      rationale: "Ingefær er en rotstokk; nærmeste kategori i snapshotet.",
    };
    expect(await dispatch(ports, KUNNSKAP, { action: "fill_gap", input })).toMatchObject({
      code: "internal_error",
    });
    expect(enqueued).toEqual([]);
    const retry = await dispatch(ports, KUNNSKAP, { action: "fill_gap", input });
    expect(retry).toMatchObject({
      code: "already_covered",
      details: { qualityCheckTaskId: expect.any(String) },
    });
    expect(enqueued).toEqual([
      expect.objectContaining({ kind: "quality_check", subjectId: "ing-ingefaer" }),
    ]);
  });

  it("hull koden vet ikke kan fylles, vises med agentCanFill false og legges ikke i køen", async () => {
    const reason = "Ærlig hull: ingen forsvarlig kategori.";
    const extraGaps: OpenGap[] = [
      {
        ingredientId: "ing-salt",
        slug: "salt",
        name: "Salt",
        category: "annet",
        dimension: "environment",
        agentBlockedReason: reason,
      },
    ];
    const { ports, enqueued } = gapPorts({ extraGaps });
    const listed = await dispatch(ports, LESER, { action: "list_gaps" });
    const salt = (listed as { data: { gaps: Array<Record<string, unknown>> } }).data.gaps.find(
      (gap) => gap.ingredientId === "ing-salt",
    );
    expect(salt).toMatchObject({ agentCanFill: false, whyNot: reason });
    expect(salt).not.toHaveProperty("agentBlockedReason");

    const result = await dispatch(ports, KOORDINATOR, { action: "enqueue_gap_tasks" });
    expect(result).toMatchObject({ ok: true, data: { created: 2, remaining: 0 } });
    expect(enqueued.map((task) => task.subjectId)).not.toContain("ing-salt");
  });

  it("enqueue_gap_tasks lar ikke hull som alt er i køen spise opp grensen", async () => {
    const extraGaps: OpenGap[] = [
      { ...GAPS[0]!, ingredientId: "ing-kalkun", slug: "kalkun", name: "Kalkun" },
    ];
    const { ports, enqueued } = gapPorts({ extraGaps });
    await dispatch(ports, KOORDINATOR, { action: "enqueue_gap_tasks", input: { limit: 2 } });
    const second = await dispatch(ports, KOORDINATOR, {
      action: "enqueue_gap_tasks",
      input: { limit: 2 },
    });
    expect(second).toMatchObject({
      ok: true,
      data: { created: 1, alreadyQueued: 2, remaining: 0 },
    });
    expect(enqueued.map((task) => task.subjectId)).toContain("ing-kalkun");
  });

  it("review_fill reject avvises når opphavet er ukjent, og ingenting fjernes", async () => {
    const { ports, reverts, enqueued } = gapPorts();
    expect(
      await dispatch(ports, KONTROLL, {
        action: "review_fill",
        input: {
          taskId: UNKNOWN_ORIGIN_TASK.id,
          claimToken: TOKEN,
          verdict: "reject",
          reason: "Verdien ser feil ut.",
        },
      }),
    ).toMatchObject({ code: "unknown_origin" });
    expect(reverts).toEqual([]);
    expect(enqueued).toEqual([]);
  });

  it("review_fill reject sletter ingenting når fyllingen er endret siden", async () => {
    const { ports, enqueued, completed } = gapPorts();
    ports.gaps.revertFill = async () => ({
      ok: false as const,
      code: "changed_since_fill" as const,
      message: "endret",
    });
    expect(
      await dispatch(ports, KONTROLL, {
        action: "review_fill",
        input: {
          taskId: REVIEW_TASK.id,
          claimToken: TOKEN,
          verdict: "reject",
          reason: "Verdien ser feil ut.",
        },
      }),
    ).toMatchObject({ code: "changed_since_fill" });
    expect(enqueued).toEqual([]);
    expect(completed).toEqual([]);
  });
});
