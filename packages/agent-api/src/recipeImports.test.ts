import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dispatch } from "./dispatch";
import type { RecipeImportPort, RecipeImportView, SubmitLinksOutcome } from "./recipeImports";
import { fakePorts, KEY_FOR, memoryQueue } from "./testPorts";

const TOKEN = "5d2f0c1a-7b3e-4f6a-9c8d-1e2f3a4b5c6d";
const NOW = new Date("2026-12-10T12:00:00Z");
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

function view(id: string, overrides: Partial<RecipeImportView>): RecipeImportView {
  return {
    submissionId: id,
    sourceTitle: `Oppskrift ${id}`,
    submittedAt: minutesAgo(45),
    state: "waiting_for_intake",
    candidate: null,
    runRequestedAt: null,
    ...overrides,
  };
}

function setup(views: RecipeImportView[]) {
  const base = fakePorts();
  const { queue, tasks, claim } = memoryQueue(base.ports.queue);
  const imports = new Map(views.map((item) => [item.submissionId, item]));
  const runs: string[][] = [];
  const submitCalls: Array<Parameters<RecipeImportPort["submitLinks"]>[0]> = [];
  const submitOutcome: { current: SubmitLinksOutcome } = {
    current: { ok: true, submitted: [], alreadyKnown: [], failed: [], run: null },
  };
  const released: Array<{ taskId: string; reason: string; note: string | null }> = [];
  const port: RecipeImportPort = {
    list: async () => [...imports.values()],
    get: async (id) => imports.get(id) ?? null,
    requestRun: async (ids) => {
      runs.push(ids);
      for (const id of ids) {
        imports.set(id, { ...imports.get(id)!, runRequestedAt: NOW.toISOString() });
      }
      return { outcome: "sent" };
    },
    submitLinks: async (input) => {
      submitCalls.push(input);
      return submitOutcome.current;
    },
  };
  const ports = {
    ...base.ports,
    queue: {
      ...queue,
      release: async (
        _key: string,
        taskId: string,
        _token: string,
        reason: string,
        note: string | null,
      ) => {
        released.push({ taskId, reason, note });
        tasks.set(taskId, { ...tasks.get(taskId)!, status: "blocked" });
        return { ok: true as const, value: tasks.get(taskId)! };
      },
    },
    recipeImports: port,
  };
  const follow = async (id: string) => {
    const task = [...tasks.values()].find(
      (item) => item.kind === "import_recipe" && item.subjectId === id && item.status === "pending",
    )!;
    claim(task.id);
    return dispatch(ports, KEY_FOR.kunnskap, {
      action: "follow_up_import",
      input: { taskId: task.id, claimToken: TOKEN },
    });
  };
  const enqueue = () =>
    dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_import_tasks" });
  return { ports, tasks, runs, released, imports, follow, enqueue, submitCalls, submitOutcome };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("nye oppskrifter fra admin i agentkøen (ADR 0188)", () => {
  it("koordinatoren legger bare innsendinger som ikke er i pipelinen, i kø, idempotent", async () => {
    const { ports, tasks, enqueue } = setup([
      view("a", {}),
      view("b", {
        state: "in_pipeline",
        candidate: { candidateId: "c", status: "published", recipeTitle: "B" },
      }),
      view("c", { state: "taken_in" }),
    ]);
    expect(
      await dispatch(ports, KEY_FOR.kunnskap, { action: "enqueue_recipe_import_tasks" }),
    ).toMatchObject({ code: "forbidden" });
    expect(await enqueue()).toMatchObject({ ok: true, data: { unresolved: 2, created: 2 } });
    expect(
      [...tasks.values()].map((task) => [task.kind, task.subjectType, task.subjectId]),
    ).toEqual([
      ["import_recipe", "submission", "a"],
      ["import_recipe", "submission", "c"],
    ]);
    expect(await enqueue()).toMatchObject({ ok: true, data: { created: 0, alreadyQueued: 2 } });
  });

  it("en innsending som ikke er tatt inn etter 30 minutter, får én ny kjøring", async () => {
    const { runs, follow, enqueue } = setup([view("a", {})]);
    await enqueue();
    expect(await follow("a")).toMatchObject({
      ok: true,
      data: { state: "waiting_for_intake", runRequested: "sent", completed: true },
    });
    expect(runs).toEqual([["a"]]);
    // Neste runde: kjøringen er bedt om nylig, så ingen ny.
    await enqueue();
    expect(await follow("a")).toMatchObject({ ok: true, data: { runRequested: null } });
    expect(runs).toHaveLength(1);
  });

  it("en fersk innsending får ingen ekstra kjøring (utføreren er alt varslet)", async () => {
    const { runs, follow, enqueue } = setup([view("a", { submittedAt: minutesAgo(5) })]);
    await enqueue();
    expect(await follow("a")).toMatchObject({ ok: true, data: { runRequested: null } });
    expect(runs).toEqual([]);
  });

  it("ekstern kilde og innsendinger som står fast, blokkeres med forklaring", async () => {
    const { released, follow, enqueue } = setup([
      view("ekstern", { state: "external_source" }),
      view("fast", { state: "taken_in", submittedAt: minutesAgo(25 * 60) }),
    ]);
    await enqueue();
    expect(await follow("ekstern")).toMatchObject({ ok: true, data: { blocked: true } });
    expect(await follow("fast")).toMatchObject({ ok: true, data: { stuck: true, blocked: true } });
    expect(released.map((item) => item.reason)).toEqual(["blocked", "blocked"]);
    expect(released[0]!.note).toContain("ikke er godkjent");
  });

  it("en innsending i pipelinen leveres, og trinn C/D tar over", async () => {
    const { imports, follow, enqueue } = setup([view("a", {})]);
    await enqueue();
    imports.set("a", {
      ...imports.get("a")!,
      state: "in_pipeline",
      candidate: { candidateId: "cand-1", status: "needs_review", recipeTitle: "Suppe" },
    });
    expect(await follow("a")).toMatchObject({
      ok: true,
      data: { state: "in_pipeline", candidate: { candidateId: "cand-1" }, completed: true },
    });
  });
});

describe("bestilte oppskriftslenker (ADR 20261228-mpzw)", () => {
  const url = "https://en.wikibooks.org/wiki/Cookbook:Falafel";
  const order = { urls: [url], orderMessageId: "cmsg_012YDkr8PxKh53tRsbUd" };
  const submit = (ports: ReturnType<typeof setup>["ports"], key: string, input: unknown) =>
    dispatch(ports, key, { action: "submit_recipe_links", input });

  it("er bare for koordinatoren", async () => {
    const { ports, submitCalls } = setup([]);
    for (const key of [KEY_FOR.les, KEY_FOR.kunnskap, KEY_FOR.kontroll]) {
      expect(await submit(ports, key, order)).toMatchObject({ code: "forbidden" });
    }
    expect(submitCalls).toEqual([]);
  });

  it("krever bestillingen, og tar ikke imot oppskriftstekst eller mer enn ti lenker", async () => {
    const { ports, submitCalls } = setup([]);
    for (const input of [
      { urls: [url] },
      { ...order, orderMessageId: "https://github.com/peohol/etisk-mat/issues/1" },
      { ...order, rawText: "2 egg" },
      { ...order, urls: [] },
      { ...order, urls: Array.from({ length: 11 }, (_, index) => `${url}_${index}`) },
    ]) {
      expect(await submit(ports, KEY_FOR.koordinator, input)).toMatchObject({
        code: "invalid_input",
      });
    }
    expect(submitCalls).toEqual([]);
  });

  it("sender lenkene videre med hvem som sendte dem, og sier hva som skjedde", async () => {
    const { ports, submitCalls, submitOutcome } = setup([]);
    submitOutcome.current = {
      ok: true,
      submitted: [{ url, submissionId: "sub-1" }],
      alreadyKnown: [],
      failed: [],
      run: "sent",
    };
    expect(await submit(ports, KEY_FOR.koordinator, order)).toMatchObject({
      ok: true,
      data: { submitted: [{ submissionId: "sub-1" }], run: "sent" },
    });
    expect(submitCalls).toEqual([{ ...order, submittedBy: expect.any(String) }]);

    submitOutcome.current = { ok: false, code: "source_not_approved", notApproved: [url] };
    expect(await submit(ports, KEY_FOR.koordinator, order)).toMatchObject({
      ok: false,
      code: "source_not_approved",
      details: { notApproved: [url] },
    });
  });
});
