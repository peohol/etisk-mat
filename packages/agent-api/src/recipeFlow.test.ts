import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentTask } from "@etisk-mat/domain";
import { dispatch } from "./dispatch";
import type { OpenGap } from "./ports";
import type { PipelineRunPort, PipelineRunView } from "./recipeFlow";
import type { RecipeImportView } from "./recipeImports";
import type { RecipeDecisionView } from "./recipeDecisions";
import type { AwaitingRerun, HeldBackRecipe } from "./recipeIssues";
import { fakePorts, KEY_FOR, memoryQueue, TASK } from "./testPorts";

const NOW = new Date("2026-12-26T12:00:00Z");
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000).toISOString();

function setup(
  state: {
    awaiting?: string[];
    imports?: Array<Partial<RecipeImportView> & { submissionId: string }>;
    inProgress?: PipelineRunView[];
    leftBehind?: PipelineRunView[];
    tried?: string[];
    heldBack?: HeldBackRecipe[];
    decidable?: Array<Pick<RecipeDecisionView, "candidateId" | "status">>;
    gaps?: OpenGap[];
    syncRemaining?: number;
    gapsFail?: boolean;
  } = {},
) {
  const base = fakePorts();
  const { queue, tasks } = memoryQueue(base.ports.queue);
  const requests: Array<{ candidateIds: string[]; submissionIds: string[] }> = [];
  const awaiting: AwaitingRerun[] = (state.awaiting ?? []).map((candidateId) => ({
    candidateId,
    recipeTitle: `Tittel ${candidateId}`,
    ingredientIds: ["ing-pasta", "ing-ost"],
    resolutions: 1,
    ...(state.tried?.includes(candidateId) ? { triedAt: hoursAgo(2) } : {}),
  }));
  const pipelineRuns: PipelineRunPort = {
    listInProgress: async () => state.inProgress ?? [],
    listSubmissionsLeftBehind: async () => state.leftBehind ?? [],
    request: async (targets) => {
      requests.push(targets);
      return { outcome: "sent" };
    },
  };
  const ports = {
    ...base.ports,
    queue,
    pipelineRuns,
    newIngredients: {
      syncFromPipeline: async () => ({
        ok: true as const,
        added: [],
        conflicts: [],
        unusedDraftIds: [],
        remaining: state.syncRemaining ?? 0,
      }),
      listDecisions: async () => [],
    } as never,
    gaps: {
      listOpenGaps: async () => {
        if (state.gapsFail) throw new Error("databasen svarte ikke");
        return state.gaps ?? [];
      },
    } as never,
    recipeIssues: {
      listOpenIssues: async () => [],
      rerunOverview: async () => ({ awaiting, heldBack: state.heldBack ?? [] }),
    } as never,
    recipeDecisions: {
      list: async () =>
        (state.decidable ?? []).map((view) => ({
          ...view,
          decision: null,
          rerunInProgress: false,
          unappliedResolutions: 0,
          openIssues: { agentFixable: 0, other: 0 },
          fingerprint: "f",
        })),
    } as never,
    recipeImports: {
      list: async () =>
        (state.imports ?? []).map((view) => ({
          sourceTitle: `Oppskrift ${view.submissionId}`,
          submittedAt: hoursAgo(1),
          state: "waiting_for_intake" as const,
          candidate: null,
          runRequestedAt: null,
          ...view,
        })),
    } as never,
  };
  const addTask = (task: Partial<AgentTask>) => {
    const id = `10000000-0000-4000-8000-${String(tasks.size + 1).padStart(12, "0")}`;
    tasks.set(id, { ...TASK, status: "pending", updatedAt: hoursAgo(0.5), ...task, id });
  };
  const advance = async (input = {}) => {
    const result = await dispatch(ports, KEY_FOR.koordinator, {
      action: "advance_recipe_flow",
      input,
    });
    if (!result.ok) throw new Error(result.message);
    return result.data as {
      callAgain?: boolean;
      steps: Record<string, { created: number; failed?: string }>;
      run: { outcome: string; waitingForTasks: string[] };
      waiting: {
        work: object;
        review: object;
        onlyReviewLeft: boolean;
        blocked: object[];
        fingerprint: string;
      };
      attention: Array<{ reason: string; id?: string }>;
    };
  };
  return { ports, tasks, requests, addTask, advance };
}

const run = (id: string, hours: number, type: PipelineRunView["type"] = "recipe") => ({
  type,
  id,
  title: null,
  requestedAt: hoursAgo(hours),
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("oppskriftsflyten (advance_recipe_flow)", () => {
  it("er bare for koordinatoren", async () => {
    const { ports } = setup();
    for (const role of ["les", "kunnskap", "kontroll"] as const) {
      expect(await dispatch(ports, KEY_FOR[role], { action: "advance_recipe_flow" })).toMatchObject(
        { ok: false, code: "forbidden" },
      );
    }
  });

  it("legger datahull i køen, venter på dem, og melder det samme bare én gang", async () => {
    const { advance, requests } = setup({
      awaiting: ["k1"],
      gaps: [
        {
          ingredientId: "ing-pasta",
          slug: "pasta",
          name: "Pasta",
          category: "korn",
          dimension: "nutrition",
        } as unknown as OpenGap,
      ],
    });
    // Køen i testen gir nye oppgaver en fast dato; flytt klokka dit så de er ferske.
    vi.setSystemTime(new Date(Date.parse(TASK.updatedAt) + 3_600_000));
    const first = await advance();
    expect(first.steps.enqueue_gap_tasks).toEqual({ created: 1 });
    expect(first.waiting.work).toEqual({ "fill_gap: nutrition": 1 });
    expect(first.run).toMatchObject({ outcome: "nothing_to_run", waitingForTasks: ["Tittel k1"] });
    const second = await advance();
    expect(second.steps.enqueue_gap_tasks).toEqual({ created: 0 });
    expect(second.waiting.fingerprint).toBe(first.waiting.fingerprint);
    expect(requests).toEqual([]);
  });

  it("ber om én samlet kjøring for klare oppskrifter og innsendinger som har ventet", async () => {
    const { advance, requests } = setup({
      awaiting: ["k1", "k2"],
      imports: [
        { submissionId: "s1" },
        { submissionId: "s-ny", submittedAt: hoursAgo(0.2) },
        { submissionId: "s-inne", state: "in_pipeline" },
      ],
    });
    expect((await advance()).run.outcome).toBe("sent");
    expect(requests).toEqual([{ candidateIds: ["k1", "k2"], submissionIds: ["s1"] }]);
  });

  it("bestiller ingenting mens en kjøring pågår, og sier fra når den har stått i tre timer", async () => {
    const fresh = setup({ awaiting: ["k1"], inProgress: [run("k9", 1)] });
    expect(await fresh.advance()).toMatchObject({
      run: { outcome: "run_in_progress" },
      attention: [],
    });
    const overdue = setup({ awaiting: ["k1"], inProgress: [run("k9", 3)] });
    expect((await overdue.advance()).attention).toMatchObject([
      { reason: "run_overdue", id: "k9" },
    ]);
    expect([...fresh.requests, ...overdue.requests]).toEqual([]);
  });

  it("bestiller ingen kjøring bare for en oppskrift som venter på svar, men låser den når andre er klare", async () => {
    const alone = setup({ awaiting: ["k1"] });
    const { advance, addTask, requests } = setup({ awaiting: ["k1", "k2"] });
    const blocked: Partial<AgentTask> = {
      kind: "resolve_recipe_issue",
      subjectType: "candidate",
      subjectId: "k1",
      status: "blocked",
      blockedReason: "needs_clarification",
      updatedAt: hoursAgo(48),
    };
    alone.addTask(blocked);
    expect((await alone.advance()).run.outcome).toBe("nothing_to_run");
    addTask(blocked);
    const result = await advance();
    expect(result.run).toMatchObject({ outcome: "sent", waitingForTasks: ["Tittel k1"] });
    // Kjøringen tar i bruk løsningene som alt er lagret på k1, så den må låses imens.
    expect(requests).toEqual([{ candidateIds: ["k1", "k2"], submissionIds: [] }]);
    expect(result.waiting.blocked).toHaveLength(1);
  });

  it("lager ingen vurderingsoppgave for en tilbakeholdt oppskrift, så den kan kjøres når dataene er der", async () => {
    const { advance, requests } = setup({
      awaiting: ["k1"],
      decidable: [{ candidateId: "k1", status: "blocked_on_ingredients" }],
    });
    const result = await advance();
    expect(result.steps.enqueue_recipe_decision_tasks).toEqual({ created: 0 });
    expect(result.run.outcome).toBe("sent");
    expect(requests).toEqual([{ candidateIds: ["k1"], submissionIds: [] }]);

    const review = setup({ decidable: [{ candidateId: "k2", status: "needs_review" }] });
    expect((await review.advance()).steps.enqueue_recipe_decision_tasks).toEqual({ created: 1 });
  });

  it("bestiller ingen avgrenset kjøring når noe utenfor er klart, for kjøringen ville tatt det med", async () => {
    const recipe = setup({ awaiting: ["k1", "k2"] });
    expect((await recipe.advance({ candidateIds: ["k1"] })).run).toMatchObject({
      outcome: "outside_scope",
      ready: ["Tittel k1"],
      outsideScope: ["Tittel k2"],
    });
    expect(recipe.requests).toEqual([]);
    // Også en helt fersk innsending ville blitt tatt inn.
    const submission = setup({
      awaiting: ["k1"],
      imports: [{ submissionId: "s1", submittedAt: hoursAgo(0) }],
    });
    expect((await submission.advance({ candidateIds: ["k1"] })).run).toMatchObject({
      outcome: "outside_scope",
      outsideScope: ["Oppskrift s1"],
    });
    expect(submission.requests).toEqual([]);
  });

  it("gjør aldri en ugyldig avgrensning om til et kall uten avgrensning", async () => {
    const { ports, requests, tasks } = setup({
      awaiting: ["k1"],
      decidable: [{ candidateId: "k2", status: "needs_review" }],
    });
    const invalid = [
      [],
      ["k1"],
      "[]",
      ...["", "k1", "null", "[]", "{}"].map((candidateIds) => ({ candidateIds })),
      { candidateIds: null },
      { candidateids: '["k1"]' },
    ];
    for (const input of invalid) {
      expect(
        await dispatch(ports, KEY_FOR.koordinator, { action: "advance_recipe_flow", input }),
      ).toMatchObject({ code: "invalid_input" });
    }
    expect(requests).toEqual([]);
    expect(tasks.size).toBe(0);
    // Den samme lista som tekst, slik en eldre økt sender den, avgrenser som vanlig.
    expect(
      await dispatch(ports, KEY_FOR.koordinator, {
        action: "advance_recipe_flow",
        input: { candidateIds: '["k1"]' },
      }),
    ).toMatchObject({ ok: true, data: { run: { outcome: "sent", outsideScope: [] } } });
    expect(tasks.size).toBe(0);
  });

  it("rører bare de oppgitte oppskriftene når kallet er avgrenset", async () => {
    const { advance, requests, tasks, addTask } = setup({
      awaiting: ["k1"],
      decidable: [
        { candidateId: "k3", status: "needs_review" },
        { candidateId: "k4", status: "needs_review" },
      ],
      heldBack: [{ candidateId: "k5", recipeTitle: null, missing: [] }],
    });
    // En fersk oppgave på en oppskrift utenfor avgrensningen holder ikke kjøringen igjen.
    addTask({ kind: "resolve_recipe_issue", subjectType: "candidate", subjectId: "k6" });
    const result = await advance({ candidateIds: ["k1"] });
    expect(result.run.outcome).toBe("sent");
    expect(requests).toEqual([{ candidateIds: ["k1"], submissionIds: [] }]);
    expect(result.attention).toEqual([]);
    expect(result.steps.enqueue_recipe_decision_tasks).toEqual({ created: 0 });

    await advance({ candidateIds: ["k3"] });
    expect(
      [...tasks.values()].filter((task) => task.kind === "review_recipe").map((t) => t.subjectId),
    ).toEqual(["k3"]);
  });

  it("melder en tilbakeholdt oppskrift som fast først når ingen kan fylle det den mangler", async () => {
    const heldBack: HeldBackRecipe[] = [
      {
        candidateId: "k1",
        recipeTitle: "Søtpotetfries",
        missing: [{ ingredientId: "ing-lonnesirup", name: "Lønnesirup", lacks: "nutrition" }],
      },
    ];
    const blocked = setup({ heldBack });
    blocked.addTask({ subjectId: "ing-lonnesirup", subjectDetail: "nutrition", status: "blocked" });
    // En ledig prisoppgave gir ikke næringen oppskriften mangler.
    blocked.addTask({ subjectId: "ing-lonnesirup", subjectDetail: "price" });
    expect((await blocked.advance()).attention).toEqual([
      expect.objectContaining({ reason: "held_back", id: "k1", missing: heldBack[0]!.missing }),
    ]);
    const filling = setup({
      heldBack,
      gaps: [
        {
          ingredientId: "ing-lonnesirup",
          slug: "lonnesirup",
          name: "Lønnesirup",
          category: "sotning",
          dimension: "nutrition",
        } as unknown as OpenGap,
      ],
    });
    filling.addTask({ subjectId: "ing-lonnesirup", subjectDetail: "nutrition" });
    expect((await filling.advance()).attention).toEqual([]);

    // Mangler den vekt, er det et lån til kontroll som gir den, ikke en næringsoppgave (#723).
    const lacksWeight: HeldBackRecipe[] = [
      {
        ...heldBack[0]!,
        missing: [{ ingredientId: "ing-lonnesirup", name: "Lønnesirup", lacks: "weight" }],
      },
    ];
    const loan = {
      kind: "quality_check",
      subjectId: "ing-lonnesirup",
      subjectDetail: "volume_weight",
      payload: { reviewWith: "review_borrowed_weight" },
    } as const;
    const borrowing = setup({ heldBack: lacksWeight });
    borrowing.addTask(loan);
    expect((await borrowing.advance()).attention).toEqual([]);
    const stuck = setup({ heldBack: lacksWeight });
    stuck.addTask({ ...loan, status: "blocked" });
    stuck.addTask({ subjectId: "ing-lonnesirup", subjectDetail: "nutrition" });
    expect((await stuck.advance()).attention).toEqual([
      expect.objectContaining({ reason: "held_back", id: "k1" }),
    ]);

    // Et nytt utkast: databasens id på oppgaven, fil-id-en i payload, og ingen subjectDetail.
    const draft = setup({ heldBack });
    draft.addTask({
      kind: "review_ingredient",
      subjectId: "7b0c6f1e-1111-4111-8111-111111111111",
      subjectDetail: "",
      payload: { fixtureId: "ing-lonnesirup" },
    });
    expect((await draft.advance()).attention).toEqual([]);
  });

  it("lar en oppskrift vente på ingrediensene den bruker, men ikke på pris eller gamle oppgaver", async () => {
    const review = setup({ awaiting: ["k1"] });
    review.addTask({
      kind: "quality_check",
      subjectId: "uuid-fra-databasen",
      subjectDetail: "new_ingredient",
      payload: { fixtureId: "ing-ost" },
    });
    const held = await review.advance();
    expect(held.run).toMatchObject({ outcome: "nothing_to_run", waitingForTasks: ["Tittel k1"] });
    expect(held.waiting).toMatchObject({
      work: {},
      review: { "quality_check: new_ingredient": 1 },
      onlyReviewLeft: true,
    });

    const ready = setup({ awaiting: ["k1"] });
    ready.addTask({ kind: "fill_gap", subjectId: "ing-ost", subjectDetail: "price" });
    ready.addTask({ kind: "fill_gap", subjectId: "ing-fisk", subjectDetail: "nutrition" });
    ready.addTask({
      kind: "review_ingredient",
      subjectId: "ing-pasta",
      subjectDetail: "",
      updatedAt: hoursAgo(3),
    });
    expect((await ready.advance()).run.outcome).toBe("sent");
  });

  it("venter ikke på andre oppskrifters ledige oppgaver, bare på arbeid kjøringen ville ødelagt", async () => {
    const withTask = async (task: Partial<AgentTask>) => {
      const { advance, addTask } = setup({ awaiting: ["k1", "k2"] });
      addTask({ kind: "resolve_recipe_issue", subjectType: "candidate", subjectId: "k2", ...task });
      return (await advance()).run.outcome;
    };
    expect(await withTask({})).toBe("sent");
    // Oppskriften uten lagrede løsninger låses ikke, så arbeidet der forstyrres ikke.
    expect(await withTask({ subjectId: "k9", status: "claimed" })).toBe("sent");
    expect(await withTask({ status: "claimed" })).toBe("waiting_for_round");
    expect(await withTask({ kind: "quality_check" })).toBe("waiting_for_round");
    expect(await withTask({ kind: "quality_check", updatedAt: hoursAgo(3) })).toBe("sent");
  });

  it("bestiller ikke på nytt når forrige kjøring ikke ga noe, men sier fra", async () => {
    const { advance, requests } = setup({
      awaiting: ["k1"],
      imports: [{ submissionId: "s1", submittedAt: hoursAgo(5) }],
      tried: ["k1"],
      leftBehind: [run("s1", 4, "submission")],
    });
    const result = await advance();
    expect(result.run.outcome).toBe("nothing_to_run");
    expect(requests).toEqual([]);
    expect(result.attention.map((item) => [item.reason, item.id])).toEqual([
      ["run_without_effect", "k1"],
      ["run_without_effect", "s1"],
    ]);
  });

  it("avgjør ingenting før alle nye ingredienser er overført", async () => {
    const { advance, requests } = setup({ awaiting: ["k1"], syncRemaining: 4 });
    expect(await advance()).toMatchObject({ callAgain: true });
    expect(requests).toEqual([]);
  });

  it("viser et ledd som feiler, og kjører de andre", async () => {
    const { advance } = setup({
      awaiting: ["k1"],
      gapsFail: true,
      imports: [{ submissionId: "s1", state: "external_source" }],
    });
    const result = await advance();
    expect(result.run.outcome).toBe("sent");
    expect(result.attention.map((item) => item.reason)).toEqual([
      "source_not_approved",
      "step_failed",
    ]);
  });
});
