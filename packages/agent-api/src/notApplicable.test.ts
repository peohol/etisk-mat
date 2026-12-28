import { describe, expect, it } from "vitest";
import type { AgentTask, GapNotApplicableMark } from "@etisk-mat/domain";
import { dispatch } from "./dispatch";
import { fakePorts, KEY_FOR, TASK } from "./testPorts";
import type { AgentApiPorts, EnqueueInput, OpenGap } from "./ports";
import type { NotApplicablePort } from "./notApplicable";

const TOKEN = "5d2f0c1a-7b3e-4f6a-9c8d-1e2f3a4b5c6d";
const RATIONALE = "Salt brukes i spormengder; klimabidraget er ubetydelig i alle oppskrifter.";

const gap = (over: Partial<OpenGap>): OpenGap => ({
  ingredientId: "ing-x",
  slug: "x",
  name: "X",
  category: "annet",
  dimension: "environment",
  ...over,
});

const GAPS: OpenGap[] = [
  // Ærlig hull: agenter kan ikke fylle det.
  gap({
    ingredientId: "ing-salt",
    slug: "salt",
    name: "Salt",
    agentBlockedReason: "Ærlig hull (ADR 0074).",
  }),
  // Fyllbart miljøhull.
  gap({ ingredientId: "ing-ingefaer", slug: "ingefaer", name: "Ingefær" }),
  // Vann prises aldri (ADR 0139), så prishullet trenger et menneske.
  gap({
    ingredientId: "ing-vann",
    slug: "vann",
    name: "Vann",
    dimension: "price",
    agentBlockedReason: "Prises ikke (ADR 0139).",
  }),
];

const REVIEW_TASK: AgentTask = {
  ...TASK,
  id: "7e6d5c4b-3a29-4180-9f7e-6d5c4b3a2918",
  kind: "quality_check",
  subjectId: "ing-salt",
  subjectDetail: "environment:not_applicable",
  status: "claimed",
  claimToken: TOKEN,
  claimedBy: "k-kon",
  payload: { reviewWith: "review_not_applicable", rationale: RATIONALE },
  result: null,
  completedAt: null,
};

const FILL_REVIEW_TASK: AgentTask = {
  ...REVIEW_TASK,
  id: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
  subjectDetail: "environment",
};

function mark(over: Partial<GapNotApplicableMark> = {}): GapNotApplicableMark {
  return {
    ingredientId: "ing-salt",
    dimension: "environment",
    reason: "negligible",
    rationale: RATIONALE,
    status: "awaiting_review",
    markedBy: "tråd A",
    markedAt: "2026-12-09T04:00:00.000Z",
    reviewedBy: null,
    reviewedAt: null,
    reviewNote: null,
    ...over,
  };
}

/** In-memory merkinger med samme vakter som Supabase-adapteren (ventende + samme begrunnelse). */
function memoryNotApplicable(initial: GapNotApplicableMark[] = []) {
  const marks = new Map(initial.map((m) => [`${m.ingredientId}::${m.dimension}`, m]));
  const changed = {
    ok: false as const,
    code: "changed_since_mark" as const,
    message: "endret",
  };
  const pendingMatch = (input: { ingredientId: string; dimension: string; rationale: string }) => {
    const current = marks.get(`${input.ingredientId}::${input.dimension}`);
    return current && current.status === "awaiting_review" && current.rationale === input.rationale
      ? current
      : null;
  };
  const port: NotApplicablePort = {
    list: async () => [...marks.values()],
    mark: async (input) => {
      const key = `${input.ingredientId}::${input.dimension}`;
      const existing = marks.get(key);
      if (existing) return { created: false, mark: existing };
      const created = mark({
        ingredientId: input.ingredientId,
        dimension: input.dimension,
        reason: input.reason,
        rationale: input.rationale,
        markedBy: input.markedBy,
      });
      marks.set(key, created);
      return { created: true, mark: created };
    },
    approve: async (input) => {
      const current = pendingMatch(input);
      if (!current) return changed;
      const approved = mark({
        ...current,
        status: "approved",
        reviewedBy: input.reviewedBy,
        reviewedAt: "2026-12-09T05:00:00.000Z",
        reviewNote: input.reviewNote,
      });
      marks.set(`${input.ingredientId}::${input.dimension}`, approved);
      return { ok: true, mark: approved };
    },
    remove: async (input) => {
      if (!pendingMatch(input)) return changed;
      marks.delete(`${input.ingredientId}::${input.dimension}`);
      return { ok: true, mark: null };
    },
  };
  return { port, marks };
}

function setup(initial: GapNotApplicableMark[] = []) {
  const base = fakePorts();
  const na = memoryNotApplicable(initial);
  const enqueued: EnqueueInput[] = [];
  const completed: Array<Record<string, unknown>> = [];
  const ports: AgentApiPorts = {
    ...base.ports,
    gaps: {
      listOpenGaps: async () => GAPS,
      fillGap: async () => ({ ok: false, code: "error", message: "brukes ikke" }),
      revertFill: async () => ({ ok: false, code: "error", message: "brukes ikke" }),
    },
    notApplicable: na.port,
    queue: {
      ...base.ports.queue,
      get: async (id) => [REVIEW_TASK, FILL_REVIEW_TASK].find((task) => task.id === id) ?? null,
      heartbeat: async () => ({ ok: true, value: REVIEW_TASK }),
      enqueue: async (input) => {
        enqueued.push(input);
        return { created: true, task: { ...TASK, id: "c0ffee00-0000-4000-8000-000000000000" } };
      },
      complete: async (_k, _t, _c, result) => {
        completed.push(result);
        return { ok: true, value: { alreadyRecorded: false, task: REVIEW_TASK } };
      },
    },
  };
  return { ports, marks: na.marks, enqueued, completed };
}

type ListedGap = { slug: string; dimension: string; state: string; agentCanFill: boolean };
async function listGaps(ports: AgentApiPorts, input: Record<string, unknown> = {}) {
  const result = await dispatch(ports, KEY_FOR.les, { action: "list_gaps", input });
  expect(result).toMatchObject({ ok: true });
  return (result as { data: { total: number; counts: Record<string, number>; gaps: ListedGap[] } })
    .data;
}

describe("«ikke aktuelt» for hull (ADR 0178)", () => {
  it("list_gaps skiller fyllbare hull fra hull som trenger et menneske", async () => {
    const { ports } = setup();
    const data = await listGaps(ports);
    expect(data.gaps.map((g) => [g.slug, g.state, g.agentCanFill])).toEqual([
      ["salt", "needs_human", false],
      ["ingefaer", "fillable", true],
      ["vann", "needs_human", false],
    ]);
    expect(data.counts).toEqual({
      fillable: 1,
      needs_human: 2,
      awaiting_review: 0,
      not_applicable: 0,
    });
  });

  it("mark_not_applicable merker et hull agenter ikke kan fylle og bestiller kontroll", async () => {
    const { ports, marks, enqueued } = setup();
    const result = await dispatch(ports, KEY_FOR.kunnskap, {
      action: "mark_not_applicable",
      input: {
        ingredient: "salt",
        dimension: "environment",
        reason: "negligible",
        rationale: RATIONALE,
      },
    });
    expect(result).toMatchObject({ ok: true, data: { created: true } });
    expect(marks.get("ing-salt::environment")).toMatchObject({
      status: "awaiting_review",
      markedBy: "tråd A",
    });
    expect(enqueued).toEqual([
      expect.objectContaining({
        kind: "quality_check",
        subjectId: "ing-salt",
        subjectDetail: "environment:not_applicable",
        payload: expect.objectContaining({
          reviewWith: "review_not_applicable",
          rationale: RATIONALE,
        }),
      }),
    ]);

    const data = await listGaps(ports);
    expect(data.gaps.find((g) => g.slug === "salt")).toMatchObject({
      state: "awaiting_review",
      agentCanFill: false,
    });
  });

  it("en avgjort regel kan tillate merking av et fyllbart hull (ADR 0190 pkt. 9)", async () => {
    const { ports } = setup();
    const vanilla = {
      ingredientId: "ing-vaniljeekstrakt",
      slug: "vaniljeekstrakt",
      name: "Vaniljeekstrakt",
      category: "sauser_smakstilsetninger",
      dimension: "nutrition" as const,
    };
    const input = {
      ingredient: "vaniljeekstrakt",
      dimension: "nutrition",
      reason: "negligible",
      rationale: RATIONALE,
    };
    const withGap = (allowed: boolean): AgentApiPorts => ({
      ...ports,
      gaps: {
        ...ports.gaps!,
        listOpenGaps: async () => [
          ...GAPS,
          allowed ? { ...vanilla, notApplicableAllowed: true } : vanilla,
        ],
      },
    });
    expect(
      await dispatch(withGap(false), KEY_FOR.kunnskap, { action: "mark_not_applicable", input }),
    ).toMatchObject({ code: "fillable" });
    expect(
      await dispatch(withGap(true), KEY_FOR.kunnskap, { action: "mark_not_applicable", input }),
    ).toMatchObject({ ok: true, data: { created: true } });
  });

  it("mark_not_applicable avviser fyllbare og ukjente hull, for korte begrunnelser og feil rolle", async () => {
    const { ports, marks } = setup();
    const input = {
      ingredient: "ingefaer",
      dimension: "environment",
      reason: "negligible",
      rationale: RATIONALE,
    };
    expect(
      await dispatch(ports, KEY_FOR.kunnskap, { action: "mark_not_applicable", input }),
    ).toMatchObject({ code: "fillable" });
    expect(
      await dispatch(ports, KEY_FOR.kunnskap, {
        action: "mark_not_applicable",
        input: { ...input, ingredient: "salt", dimension: "welfare" },
      }),
    ).toMatchObject({ code: "not_found" });

    expect(
      await dispatch(ports, KEY_FOR.kunnskap, {
        action: "mark_not_applicable",
        input: { ...input, ingredient: "salt", rationale: "for kort" },
      }),
    ).toMatchObject({ ok: false });
    for (const role of ["les", "kontroll"] as const) {
      expect(
        await dispatch(ports, KEY_FOR[role], {
          action: "mark_not_applicable",
          input: { ...input, ingredient: "salt" },
        }),
      ).toMatchObject({ code: "forbidden" });
    }
    expect(marks.size).toBe(0);
  });

  it("gjentatt merking er idempotent og beholder den første begrunnelsen", async () => {
    const { ports, marks } = setup([mark()]);
    const result = await dispatch(ports, KEY_FOR.koordinator, {
      action: "mark_not_applicable",
      input: {
        ingredient: "ing-salt",
        dimension: "environment",
        reason: "not_relevant",
        rationale: "En annen begrunnelse som er lang nok til å telle.",
      },
    });
    expect(result).toMatchObject({ ok: true, data: { created: false } });
    expect(marks.get("ing-salt::environment")?.rationale).toBe(RATIONALE);
  });

  it("review_not_applicable approve godkjenner, og hullet skjules fra standardlista", async () => {
    const { ports, marks, completed } = setup([mark()]);
    const input = {
      taskId: REVIEW_TASK.id,
      claimToken: TOKEN,
      verdict: "approve",
      reason: "Enig, spormengde.",
    };
    expect(
      await dispatch(ports, KEY_FOR.kunnskap, { action: "review_not_applicable", input }),
    ).toMatchObject({ code: "forbidden" });
    expect(
      await dispatch(ports, KEY_FOR.kontroll, { action: "review_not_applicable", input }),
    ).toMatchObject({ ok: true, data: { verdict: "approve", completed: true } });
    expect(marks.get("ing-salt::environment")).toMatchObject({
      status: "approved",
      reviewedBy: "kontroll",
      reviewNote: "Enig, spormengde.",
    });
    expect(completed[0]).toMatchObject({ review: { verdict: "approve", notApplicable: true } });

    const standard = await listGaps(ports);
    expect(standard.gaps.map((g) => g.slug)).not.toContain("salt");
    expect(standard.counts.not_applicable).toBe(1);
    const shown = await listGaps(ports, { states: ["not_applicable"] });
    expect(shown.gaps).toEqual([
      expect.objectContaining({ slug: "salt", state: "not_applicable" }),
    ]);
  });

  it("review_not_applicable reject fjerner merkingen, så hullet står åpent igjen", async () => {
    const { ports, marks } = setup([mark()]);
    const result = await dispatch(ports, KEY_FOR.kontroll, {
      action: "review_not_applicable",
      input: {
        taskId: REVIEW_TASK.id,
        claimToken: TOKEN,
        verdict: "reject",
        reason: "Salt brukes i store mengder i sylting.",
      },
    });
    expect(result).toMatchObject({ ok: true, data: { verdict: "reject" } });
    expect(marks.size).toBe(0);
    const data = await listGaps(ports);
    expect(data.gaps.find((g) => g.slug === "salt")?.state).toBe("needs_human");
  });

  it("review_not_applicable rører ikke en merking som er endret, og avviser fyllkontroller", async () => {
    const { ports, marks, completed } = setup([
      mark({ rationale: "En helt annen begrunnelse enn den som ble kontrollert." }),
    ]);
    const input = {
      taskId: REVIEW_TASK.id,
      claimToken: TOKEN,
      verdict: "reject",
      reason: "Uenig i vurderingen.",
    };
    expect(
      await dispatch(ports, KEY_FOR.kontroll, { action: "review_not_applicable", input }),
    ).toMatchObject({ code: "changed_since_mark" });
    expect(marks.size).toBe(1);
    expect(completed).toEqual([]);
    expect(
      await dispatch(ports, KEY_FOR.kontroll, {
        action: "review_not_applicable",
        input: { ...input, taskId: FILL_REVIEW_TASK.id },
      }),
    ).toMatchObject({ code: "wrong_task" });
  });

  it("enqueue_gap_tasks hopper over merkede hull", async () => {
    const { ports, enqueued } = setup([
      mark({
        ingredientId: "ing-ingefaer",
        status: "approved",
        reviewedBy: "k",
        reviewedAt: "2026-12-09T05:00:00.000Z",
        reviewNote: "ok",
      }),
    ]);
    const result = await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_gap_tasks" });
    expect(result).toMatchObject({ ok: true, data: { considered: 0, created: 0 } });
    expect(enqueued).toEqual([]);
  });

  it("en godkjent merking åpnes igjen når en oppskrift bruker mer enn den dekker (#938)", async () => {
    const approved = mark({
      ingredientId: "ing-chilisaus",
      dimension: "nutrition",
      status: "approved",
      reviewedBy: "k",
      reviewedAt: "2026-12-09T05:00:00.000Z",
      reviewNote: "ok",
    });
    const { ports, enqueued } = setup([approved]);
    const sauce = gap({
      ingredientId: "ing-chilisaus",
      slug: "chilisaus",
      name: "Chilisaus",
      dimension: "nutrition",
    });
    const show = (item: OpenGap) => {
      ports.gaps = { ...ports.gaps!, listOpenGaps: async () => [item] };
    };
    show(sauce);
    expect((await listGaps(ports)).counts).toMatchObject({ fillable: 0, not_applicable: 1 });
    show({ ...sauce, openInRecipes: ["Laks med chilisaus"] });
    expect((await listGaps(ports)).gaps).toMatchObject([
      { state: "fillable", openInRecipes: ["Laks med chilisaus"] },
    ]);
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_gap_tasks" });
    expect(enqueued).toMatchObject([
      { subjectId: "ing-chilisaus", payload: { openInRecipes: ["Laks med chilisaus"] } },
    ]);
    const again = {
      ingredient: "chilisaus",
      dimension: "nutrition",
      reason: "negligible",
      rationale: RATIONALE,
    };
    ports.gaps = {
      ...ports.gaps!,
      listOpenGaps: async () => [
        { ...sauce, openInRecipes: ["Laks med chilisaus"], agentBlockedReason: "Ingen kilde." },
      ],
    };
    expect(
      await dispatch(ports, KEY_FOR.kunnskap, { action: "mark_not_applicable", input: again }),
    ).toMatchObject({ ok: false, code: "above_taste_amount" });
  });

  it("list_gaps virker når merkingene ikke kan leses (f.eks. før migrasjonen)", async () => {
    const { ports } = setup();
    ports.notApplicable = {
      ...ports.notApplicable!,
      list: async () => Promise.reject(new Error("mangler tabell")),
    };
    const data = await listGaps(ports);
    expect(data.total).toBe(3);
  });

  it("en ny merking mellom fjerning og levering får sin egen kontroll", async () => {
    const { ports, marks, enqueued } = setup([mark()]);
    const complete = ports.queue.complete;
    ports.queue = {
      ...ports.queue,
      complete: async (...args) => {
        // En annen tråd merker hullet på nytt mens kontrollen leveres.
        marks.set(
          "ing-salt::environment",
          mark({ rationale: "Ny begrunnelse fra en annen tråd, lang nok." }),
        );
        return complete(...args);
      },
    };
    const result = await dispatch(ports, KEY_FOR.kontroll, {
      action: "review_not_applicable",
      input: {
        taskId: REVIEW_TASK.id,
        claimToken: TOKEN,
        verdict: "reject",
        reason: "Uenig i vurderingen.",
      },
    });
    expect(result).toMatchObject({ ok: true, data: { verdict: "reject" } });
    expect(
      (result as { data: { followUpReviewTaskId: string | null } }).data.followUpReviewTaskId,
    ).not.toBeNull();
    expect(enqueued).toEqual([
      expect.objectContaining({
        subjectDetail: "environment:not_applicable",
        payload: expect.objectContaining({
          rationale: "Ny begrunnelse fra en annen tråd, lang nok.",
        }),
      }),
    ]);
  });

  it("godkjenning bestiller ingen ny kontroll", async () => {
    const { ports, enqueued } = setup([mark()]);
    await dispatch(ports, KEY_FOR.kontroll, {
      action: "review_not_applicable",
      input: {
        taskId: REVIEW_TASK.id,
        claimToken: TOKEN,
        verdict: "approve",
        reason: "Enig, spormengde.",
      },
    });
    expect(enqueued).toEqual([]);
  });
});
