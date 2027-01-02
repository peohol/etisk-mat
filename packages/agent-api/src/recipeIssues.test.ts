import { describe, expect, it } from "vitest";
import { refetchOrderId, stepsOrderId, type Clarification } from "@etisk-mat/domain";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import type { ClarificationPort } from "./clarification";
import { dispatch } from "./dispatch";
import {
  agentActionsForIssue,
  type ProposedRecipeResolution,
  type RecipeIssueRecipe,
  type RecipeIssuePort,
  type DrainedShareLookup,
  type PackageWeightLookup,
  type PackageWeightRequest,
  type RecipeIssueView,
} from "./recipeIssues";
import type { GapPort } from "./ports";
import { fakePorts, KEY_FOR, memoryQueue } from "./testPorts";

const CANDIDATE = "6f6b30f7-202c-4d3c-9cb0-4ed4840cafd3";
const RATIONALE = "Kilden sier ¼ chili, så mengden er en kvart stk.";
const REASON = "Mengden står i notatet på linjen og stemmer med kilden.";

function issue(
  id: string,
  kind: RecipeIssueView["kind"],
  severity: RecipeIssueView["severity"] = "blocker",
): RecipeIssueView {
  return {
    issueId: id,
    candidateId: CANDIDATE,
    recipeTitle: "Gazpacho",
    kind,
    severity,
    explanation: "Forklaring.",
    agentSuggestion: null,
    subject: { linePosition: 8, ingredientName: "Chili", stepOrder: null, equipmentName: null },
    context: null,
  };
}

const QUANTITY = issue("issue-q-line8", "ill_defined_quantity");
const EQUIPMENT = issue("issue-kniv", "unused_equipment", "warning");
const DATA_GAP = issue("issue-miljo", "missing_environment", "warning");

const PORTIONS: RecipeIssueView = {
  ...issue("issue-portions", "unreviewed_portions"),
  severity: "blocker",
};
const SERVINGS: RecipeIssueView = {
  ...issue("issue-servings", "missing_servings"),
  subject: { linePosition: null, ingredientName: null, stepOrder: null, equipmentName: null },
};

/** Brødet i «2–3 slices of bread, buttered», med høyeste verdi. */
const BREAD: RecipeIssueRecipe["ingredients"][number] = {
  position: 9,
  ingredientId: "ing-brod",
  name: "Brød",
  displayQuantity: 3,
  displayUnit: "stk",
  countedUnit: "skive",
  note: null,
  optional: false,
  unspecifiedQuantity: false,
  section: null,
  sourceLines: ["2–3 slices of bread, buttered"],
};

/** Alle oppskrifter kan bestilles, unntatt «ukjent». */
const checkCandidates: RecipeIssuePort["checkCodeFix"] = async (candidateIds) =>
  candidateIds.map((candidateId) => ({
    candidateId,
    recipeTitle: "Gazpacho",
    problem: candidateId === "ukjent" ? "ukjent oppskrift." : null,
  }));

function setup(
  lineOverride: Partial<RecipeIssueRecipe["ingredients"][number]> = {},
  otherLines: RecipeIssueRecipe["ingredients"] = [],
  issues: RecipeIssueView[] = [QUANTITY, EQUIPMENT, DATA_GAP],
  recipeOverride: Partial<RecipeIssueRecipe> = {},
) {
  const base = fakePorts();
  const { queue, tasks, claim, find } = memoryQueue(base.ports.queue);
  let open = issues;
  const recorded: Array<ProposedRecipeResolution & { reviewedBy: string }> = [];
  const reruns: string[][] = [];
  let fingerprint = "v1";
  let running = false;
  const port: RecipeIssuePort = {
    listOpenIssues: async () => open,
    getIssue: async (issueId) => {
      const found = open.find((item) => item.issueId === issueId);
      if (found && running) return { rerunInProgress: true };
      return found
        ? {
            issue: found,
            recipe: {
              title: "Gazpacho",
              servings: 4,
              source: { title: "Kilde", url: null },
              ingredients: [
                {
                  position: 8,
                  ingredientId: "ing-chili",
                  name: "Chili",
                  displayQuantity: null,
                  displayUnit: null,
                  countedUnit: null,
                  note: "¼ chili",
                  optional: true,
                  unspecifiedQuantity: true,
                  section: null,
                  ...lineOverride,
                },
                ...otherLines,
              ],
              equipment: ["Kniv"],
              preparationSteps: [],
              cookingSteps: [],
              steps: ["Bland alt."],
              ...recipeOverride,
            },
          }
        : null;
    },
    preview: async (proposal) =>
      open.some((item) => item.issueId === proposal.issueId)
        ? { ok: true, preview: { action: proposal.action, applied: true }, fingerprint }
        : { ok: false, code: "not_open", message: "Ikke åpent." },
    record: async (proposal) => {
      if (running) return { ok: false, code: "rerun_in_progress", message: "Kjøring pågår." };
      if (proposal.fingerprint !== fingerprint) {
        return { ok: false, code: "stale_proposal", message: "Endret." };
      }
      if (recorded.some((item) => item.issueId === proposal.issueId)) {
        return { ok: false, code: "already_resolved", message: "Avgjort." };
      }
      recorded.push(proposal);
      open = open.filter((item) => item.issueId !== proposal.issueId);
      return { ok: true };
    },
    rerunOverview: async () => ({ awaiting: await port.listAwaitingRerun(), heldBack: [] }),
    listAwaitingRerun: async () =>
      recorded.length > 0 && !running
        ? [
            {
              candidateId: CANDIDATE,
              recipeTitle: "Gazpacho",
              ingredientIds: [],
              resolutions: recorded.length,
            },
          ]
        : [],
    listRerunsInProgress: async () =>
      running
        ? [{ candidateId: CANDIDATE, recipeTitle: "Gazpacho", requestedAt: "2026-12-09T16:00:00Z" }]
        : [],
    checkCodeFix: checkCandidates,
    checkRefetch: checkCandidates,
    requestRerun: async (candidateIds, _reason, refetch) => {
      running = true;
      reruns.push([
        ...candidateIds,
        ...(refetch?.refetchIds ?? []).map((id) => refetchOrderId(id, refetch?.rereadUnchanged)),
        ...(refetch?.stepsOnlyIds ?? []).map(stepsOrderId),
      ]);
      return { outcome: "sent" };
    },
  };
  const ports = { ...base.ports, queue, recipeIssues: port };
  const resolveOne = (issueId: string) => {
    const [task] = [...tasks.values()].filter(
      (item) => item.kind === "resolve_recipe_issue" && item.subjectDetail === issueId,
    );
    return task!;
  };
  return {
    ports,
    tasks,
    claim,
    find,
    recorded,
    reruns,
    resolveOne,
    changeRecipe: () => {
      fingerprint = "v2";
    },
    closeByEditor: (issueId: string) => {
      open = open.filter((item) => item.issueId !== issueId);
    },
  };
}

const TOKEN = "5d2f0c1a-7b3e-4f6a-9c8d-1e2f3a4b5c6d";
const SET_QUANTITY = { action: "set_quantity", displayQuantity: 0.25, displayUnit: "stk" };

describe("samlet ny kjøring", () => {
  it("ingenting å kjøre gir ingen kjøring", async () => {
    const { ports, reruns } = setup();
    expect(
      await dispatch(ports, KEY_FOR.koordinator, { action: "request_recipe_reruns" }),
    ).toMatchObject({ ok: true, data: { outcome: "nothing_to_run" } });
    expect(reruns).toEqual([]);
  });
});

describe("ny kjøring etter en koderettelse", () => {
  const order = (ports: Parameters<typeof dispatch>[0], key: string, input: object) =>
    dispatch(ports, key, { action: "request_recipe_reruns", input });

  it("bestiller en oppskrift uten noe annet å ta i bruk, men aldri under en kjøring", async () => {
    const { ports, reruns } = setup();
    expect(await order(ports, KEY_FOR.koordinator, {})).toMatchObject({
      ok: true,
      data: { outcome: "nothing_to_run" },
    });
    const codeFix = { pullRequest: 720, candidateIds: [CANDIDATE, CANDIDATE] };
    expect(await order(ports, KEY_FOR.kunnskap, { codeFix })).toMatchObject({ code: "forbidden" });
    expect(await order(ports, KEY_FOR.koordinator, { codeFix })).toMatchObject({
      ok: true,
      data: { outcome: "sent", recipes: [{ candidateId: CANDIDATE, codeFix: 720 }] },
    });
    expect(await order(ports, KEY_FOR.koordinator, { codeFix })).toMatchObject({
      ok: true,
      data: { outcome: "nothing_to_run", runningRecipes: [{ candidateId: CANDIDATE }] },
    });
    expect(reruns).toEqual([[CANDIDATE]]);
  });

  it("bestiller ingenting når en av oppskriftene ikke kan kjøres på nytt, og sier hvorfor", async () => {
    const { ports, reruns } = setup();
    expect(
      await order(ports, KEY_FOR.koordinator, {
        codeFix: { pullRequest: 720, candidateIds: [CANDIDATE, "ukjent"] },
      }),
    ).toMatchObject({
      ok: false,
      code: "not_rerunnable",
      message: expect.stringContaining("ukjent oppskrift"),
    });
    expect(reruns).toEqual([]);
  });
});

describe("bare nye steg (ADR 20261229-st09)", () => {
  const order = (ports: Parameters<typeof dispatch>[0], key: string, input: object) =>
    dispatch(ports, key, { action: "request_recipe_reruns", input });
  const stepsOnly = { candidateIds: [CANDIDATE] };

  it("bestilles bare av koordinatoren, og ikke mens oppskriften kjøres", async () => {
    const { ports, reruns } = setup();
    expect(await order(ports, KEY_FOR.kunnskap, { stepsOnly })).toMatchObject({
      code: "forbidden",
    });
    expect(await order(ports, KEY_FOR.koordinator, { stepsOnly })).toMatchObject({
      ok: true,
      data: { outcome: "sent", recipes: [{ candidateId: CANDIDATE, stepsOnly: true }] },
    });
    expect(await order(ports, KEY_FOR.koordinator, { stepsOnly })).toMatchObject({
      ok: true,
      data: { outcome: "nothing_to_run", runningRecipes: [{ candidateId: CANDIDATE }] },
    });
    expect(reruns).toEqual([[stepsOrderId(CANDIDATE)]]);
  });

  it("bestiller ingenting når en oppskrift er ukjent, eller også skal skåres på nytt", async () => {
    const { ports, reruns } = setup();
    expect(
      await order(ports, KEY_FOR.koordinator, { stepsOnly: { candidateIds: ["ukjent"] } }),
    ).toMatchObject({ ok: false, code: "not_rerunnable" });
    expect(
      await order(ports, KEY_FOR.koordinator, {
        stepsOnly,
        codeFix: { ...stepsOnly, pullRequest: 720 },
      }),
    ).toMatchObject({
      ok: false,
      code: "not_rerunnable",
      message: expect.stringContaining("både codeFix og stepsOnly"),
    });
    expect(reruns).toEqual([]);
  });
});

describe("ny henting av kilden", () => {
  const order = (ports: Parameters<typeof dispatch>[0], key: string, candidateIds: string[]) =>
    dispatch(ports, key, {
      action: "request_recipe_reruns",
      input: { refetchSource: { candidateIds } },
    });

  it("bestilles bare av koordinatoren, og ikke mens oppskriften kjøres", async () => {
    const { ports, reruns } = setup();
    expect(await order(ports, KEY_FOR.kunnskap, [CANDIDATE])).toMatchObject({ code: "forbidden" });
    expect(await order(ports, KEY_FOR.koordinator, [CANDIDATE])).toMatchObject({
      ok: true,
      data: { outcome: "sent", recipes: [{ candidateId: CANDIDATE, refetchSource: true }] },
    });
    expect(await order(ports, KEY_FOR.koordinator, [CANDIDATE])).toMatchObject({
      ok: true,
      data: { outcome: "nothing_to_run" },
    });
    expect(reruns).toEqual([[`refetch:${CANDIDATE}`]]);
  });

  it("leser en uendret side på nytt når koden som leser kilden, er rettet (#862)", async () => {
    const { ports, reruns } = setup();
    expect(
      await dispatch(ports, KEY_FOR.koordinator, {
        action: "request_recipe_reruns",
        input: { refetchSource: { candidateIds: [CANDIDATE], codeFixPullRequest: 863 } },
      }),
    ).toMatchObject({
      ok: true,
      data: { recipes: [{ candidateId: CANDIDATE, refetchSource: true, codeFix: 863 }] },
    });
    expect(reruns).toEqual([[`refetch:reread:${CANDIDATE}`]]);
  });

  it("bestiller ingenting når en av kildene ikke kan hentes", async () => {
    const { ports, reruns } = setup();
    expect(await order(ports, KEY_FOR.koordinator, [CANDIDATE, "ukjent"])).toMatchObject({
      ok: false,
      code: "not_refetchable",
      message: expect.stringContaining("ukjent oppskrift"),
    });
    expect(reruns).toEqual([]);
  });
});

describe("lovlige handlinger for agenter", () => {
  it("datahull og tall-handlinger er ikke med, og blokkerende problemer kan ikke avvises", () => {
    expect(agentActionsForIssue(QUANTITY)).toEqual([
      "set_quantity",
      "accept_unspecified",
      "remove",
      "requeue",
    ]);
    expect(agentActionsForIssue(EQUIPMENT)).toEqual(["edit_steps", "remove", "dismiss", "requeue"]);
    expect(agentActionsForIssue(DATA_GAP)).toEqual([]);
    expect(agentActionsForIssue(issue("x", "composite_ingredient"))).toEqual([
      "link_subrecipe",
      "requeue",
    ]);
  });
});

describe("spørsmål på oppskrifter gjennom agentkøen", () => {
  it("koordinatoren legger bare oppskriftsproblemer i køen, idempotent og blokkere først", async () => {
    const { ports, tasks } = setup();
    expect(
      await dispatch(ports, KEY_FOR.kunnskap, { action: "enqueue_recipe_issue_tasks" }),
    ).toMatchObject({ code: "forbidden" });
    const first = await dispatch(ports, KEY_FOR.koordinator, {
      action: "enqueue_recipe_issue_tasks",
    });
    expect(first).toMatchObject({ ok: true, data: { created: 2 } });
    const queued = [...tasks.values()];
    expect(queued.map((task) => task.subjectDetail).sort()).toEqual([
      "issue-kniv",
      "issue-q-line8",
    ]);
    expect(queued.find((task) => task.subjectDetail === "issue-q-line8")?.priority).toBe(10);
    const again = await dispatch(ports, KEY_FOR.koordinator, {
      action: "enqueue_recipe_issue_tasks",
    });
    expect(again).toMatchObject({ ok: true, data: { created: 0, alreadyQueued: 2 } });
  });

  it("åpner en blokkert oppgave igjen når koden ser at det den ventet på, er på plass", async () => {
    const weightIssue = { ...issue("issue-vekt", "missing_weight") };
    weightIssue.subject = { ...weightIssue.subject, linePosition: 8 };
    const { ports, tasks, resolveOne } = setup({}, [], [QUANTITY, weightIssue]);
    let unresolved: Set<number> | null = new Set([8]);
    const target = {
      ...ports,
      recipeIssues: { ...ports.recipeIssues, unresolvedWeightPositions: async () => unresolved },
    };
    const enqueue = async (input = {}) => {
      const result = await dispatch(target, KEY_FOR.koordinator, {
        action: "enqueue_recipe_issue_tasks",
        input,
      });
      if (!result.ok) throw new Error(result.message);
      return (result.data as { reopened: number }).reopened;
    };
    const block = (issueId: string) => {
      const task = resolveOne(issueId);
      tasks.set(task.id, { ...task, status: "blocked", blockedReason: "needs_clarification" });
    };
    await enqueue();
    block("issue-vekt");
    block("issue-q-line8");

    // Vekten mangler fortsatt, eller kan ikke leses: ingenting åpnes.
    expect(await enqueue()).toBe(0);
    unresolved = null;
    expect(await enqueue()).toBe(0);
    unresolved = new Set();
    expect(await enqueue({ candidateIds: ["en-annen"] })).toBe(0);
    expect(await enqueue()).toBe(1);
    expect(resolveOne("issue-vekt")).toMatchObject({
      status: "pending",
      payload: { clarifications: [{ answer: expect.stringContaining("requeue") }] },
    });
    expect(resolveOne("issue-q-line8").status).toBe("blocked");

    // Blokkeres den igjen, er det av en annen grunn: ingen løkke.
    block("issue-vekt");
    expect(await enqueue()).toBe(0);
  });

  it("avbryter en ledig eller blokkert oppgave når problemet er borte, men ikke under en kjøring (#786)", async () => {
    for (const status of ["pending", "blocked", "claimed"] as const) {
      for (const running of [false, true]) {
        const { ports, tasks, resolveOne, closeByEditor } = setup();
        const enqueue = (input = {}) =>
          dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks", input });
        await enqueue();
        const task = resolveOne("issue-q-line8");
        tasks.set(task.id, { ...task, status });
        closeByEditor("issue-q-line8");
        if (running) await ports.recipeIssues!.requestRerun([CANDIDATE], "test");

        expect(await enqueue({ candidateIds: ["en-annen"] })).toMatchObject({
          data: { cancelled: 0 },
        });
        // En reservert oppgave leverer agenten selv.
        const cancels = !running && status !== "claimed";
        expect(await enqueue()).toMatchObject({
          data: { reopened: 0, cancelled: cancels ? 1 : 0 },
        });
        expect(tasks.get(task.id)!.status).toBe(cancels ? "cancelled" : status);
        // Problemet som fortsatt er åpent, beholder oppgaven sin.
        expect(resolveOne("issue-kniv").status).toBe("pending");
      }
    }
  });

  it("forslag lagres først når kontrollen godkjenner, og ber om ny kjøring", async () => {
    const { ports, claim, resolveOne, recorded, reruns, tasks } = setup();
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
    const task = resolveOne("issue-q-line8");
    claim(task.id);

    const proposed = await dispatch(ports, KEY_FOR.kunnskap, {
      action: "resolve_recipe_issue",
      input: { taskId: task.id, claimToken: TOKEN, resolution: SET_QUANTITY, rationale: RATIONALE },
    });
    expect(proposed).toMatchObject({ ok: true, data: { action: "set_quantity", completed: true } });
    expect(recorded).toEqual([]);

    const check = [...tasks.values()].find((item) => item.kind === "quality_check")!;
    expect(check.payload).toMatchObject({
      reviewWith: "review_recipe_issue",
      resolution: {
        action: "set_quantity",
        structuredPayload: { displayQuantity: 0.25, displayUnit: "stk" },
      },
    });
    // Et nytt forslag mens det første venter på kontroll, avvises.
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
    expect([...tasks.values()].filter((t) => t.kind === "resolve_recipe_issue")).toHaveLength(2);

    claim(check.id);
    expect(
      await dispatch(ports, KEY_FOR.kunnskap, {
        action: "review_recipe_issue",
        input: { taskId: check.id, claimToken: TOKEN, verdict: "approve", reason: REASON },
      }),
    ).toMatchObject({ code: "forbidden" });
    const approved = await dispatch(ports, KEY_FOR.kontroll, {
      action: "review_recipe_issue",
      input: { taskId: check.id, claimToken: TOKEN, verdict: "approve", reason: REASON },
    });
    expect(approved).toMatchObject({
      ok: true,
      data: { verdict: "approve", awaitingRerun: true },
    });
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      issueId: "issue-q-line8",
      action: "set_quantity",
      reviewedBy: "tråd A (kontrollert av kontroll)",
    });
    // Godkjenningen starter ingen kjøring selv; koordinatoren ber om én samlet kjøring etter runden.
    expect(reruns).toEqual([]);
    expect(
      await dispatch(ports, KEY_FOR.kontroll, { action: "request_recipe_reruns" }),
    ).toMatchObject({ code: "forbidden" });
    const run = await dispatch(ports, KEY_FOR.koordinator, { action: "request_recipe_reruns" });
    expect(run).toMatchObject({ ok: true, data: { outcome: "sent" } });
    expect(reruns).toEqual([[CANDIDATE]]);
  });

  it("en godkjenning mens kjøringen pågår, lagres ikke, og ingen ny kjøring bes om", async () => {
    const { ports, claim, resolveOne, recorded, reruns, tasks } = setup();
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
    const propose = async (issueId: string, resolution: Record<string, unknown>) => {
      const task = resolveOne(issueId);
      claim(task.id);
      await dispatch(ports, KEY_FOR.kunnskap, {
        action: "resolve_recipe_issue",
        input: { taskId: task.id, claimToken: TOKEN, resolution, rationale: RATIONALE },
      });
      const check = [...tasks.values()].find(
        (item) => item.kind === "quality_check" && item.subjectDetail === issueId,
      )!;
      claim(check.id);
      return check;
    };
    const approve = (taskId: string) =>
      dispatch(ports, KEY_FOR.kontroll, {
        action: "review_recipe_issue",
        input: { taskId, claimToken: TOKEN, verdict: "approve", reason: REASON },
      });
    const first = await propose("issue-q-line8", SET_QUANTITY);
    const second = await propose("issue-kniv", { action: "remove" });
    await approve(first.id);
    await dispatch(ports, KEY_FOR.koordinator, { action: "request_recipe_reruns" });

    expect(await approve(second.id)).toMatchObject({ ok: true, data: { verdict: "stale" } });
    expect(recorded.map((item) => item.issueId)).toEqual(["issue-q-line8"]);
    expect(
      await dispatch(ports, KEY_FOR.koordinator, { action: "request_recipe_reruns" }),
    ).toMatchObject({
      ok: true,
      data: { outcome: "nothing_to_run", runningRecipes: [{ candidateId: CANDIDATE }] },
    });
    expect(reruns).toEqual([[CANDIDATE]]);

    expect(
      await dispatch(ports, KEY_FOR.kunnskap, {
        action: "get_recipe_issue",
        input: { issueId: "issue-kniv" },
      }),
    ).toMatchObject({ ok: false, code: "rerun_in_progress" });
  });

  it("en reservert oppgave får beskjed om kjøringen, ikke «ikke åpent»", async () => {
    const { ports, claim, resolveOne, tasks } = setup();
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
    const first = resolveOne("issue-q-line8");
    claim(first.id);
    await dispatch(ports, KEY_FOR.kunnskap, {
      action: "resolve_recipe_issue",
      input: {
        taskId: first.id,
        claimToken: TOKEN,
        resolution: SET_QUANTITY,
        rationale: RATIONALE,
      },
    });
    const check = [...tasks.values()].find((item) => item.kind === "quality_check")!;
    claim(check.id);
    await dispatch(ports, KEY_FOR.kontroll, {
      action: "review_recipe_issue",
      input: { taskId: check.id, claimToken: TOKEN, verdict: "approve", reason: REASON },
    });
    const late = resolveOne("issue-kniv");
    claim(late.id);
    await dispatch(ports, KEY_FOR.koordinator, { action: "request_recipe_reruns" });
    expect(
      await dispatch(ports, KEY_FOR.kunnskap, {
        action: "resolve_recipe_issue",
        input: {
          taskId: late.id,
          claimToken: TOKEN,
          resolution: { action: "remove" },
          rationale: RATIONALE,
        },
      }),
    ).toMatchObject({ ok: false, code: "rerun_in_progress" });
  });

  it("godtar en linje uten mengde bare når en regel fra redaksjonen gjelder (ADR 0184)", async () => {
    const propose = async (rules: Clarification[]) => {
      const { ports, claim, resolveOne } = setup();
      const withRules = {
        ...ports,
        clarifications: {
          list: async ({ statuses }: { statuses: string[] }) =>
            rules.filter((rule) => statuses.includes(rule.status)),
        } as unknown as ClarificationPort,
      };
      await dispatch(withRules, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
      const task = resolveOne("issue-q-line8");
      claim(task.id);
      return dispatch(withRules, KEY_FOR.kunnskap, {
        action: "resolve_recipe_issue",
        input: {
          taskId: task.id,
          claimToken: TOKEN,
          resolution: { action: "accept_unspecified", note: "etter smak" },
          rationale: "Regelen sier at chili etter smak kan stå uten mengde.",
        },
      });
    };
    const rule = {
      id: "6f1c1e4a-1d2b-4c3d-8e9f-0a1b2c3d4e5f",
      status: "decided",
      title: "Krydder etter smak",
      answer: "Tillat uten mengde.",
      options: [
        { label: "Uten mengde", consequence: "Står uten mengde.", grants: ["accept_unspecified"] },
        { label: "Anslå", consequence: "Agentene anslår." },
      ],
      chosenOption: 0,
      scope: { ingredients: ["ing-chili"], taskKinds: ["resolve_recipe_issue"] },
    } as unknown as Clarification;
    expect(await propose([])).toMatchObject({ ok: false, code: "no_rule" });
    // En regel som gjelder ingrediensen, men der det valgte svaret ikke gir lov, holder ikke.
    expect(await propose([{ ...rule, chosenOption: 1 }])).toMatchObject({
      ok: false,
      code: "no_rule",
    });
    expect(await propose([{ ...rule, chosenOption: null }])).toMatchObject({
      ok: false,
      code: "no_rule",
    });
    // En regel for en annen dimensjon (pris) gir ikke lov.
    expect(
      await propose([{ ...rule, scope: { ingredients: ["ing-chili"], dimensions: ["price"] } }]),
    ).toMatchObject({ ok: false, code: "no_rule" });
    expect(await propose([rule])).toMatchObject({
      ok: true,
      data: { action: "accept_unspecified" },
    });
  });

  it.each([
    ["½ cup vegetable oil (sunflower or corn oil) for frying", 118, true],
    ["half a cup of oil for frying", 118, true],
    // Av et intervall gjelder bare høyeste verdi (#616): 3 cups = 710 ml, 2 cups = 474 ml.
    ["2 or 3 cups oil for frying", 710, true],
    ["2 or 3 cups oil for frying", 474, false],
  ])(
    "henter en tapt mengde fra kildelinjen «%s» (#609)",
    async (sourceLine, millilitres, found) => {
      const { ports, claim, resolveOne } = setup({
        ingredientId: "ing-mvt-solsikkeolje",
        name: "Solsikkeolje",
        note: "til steking",
        optional: false,
        sourceLines: [sourceLine],
      });
      await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
      const task = resolveOne("issue-q-line8");
      claim(task.id);
      const propose = (resolution: Record<string, unknown>) =>
        dispatch(ports, KEY_FOR.kunnskap, {
          action: "resolve_recipe_issue",
          input: {
            taskId: task.id,
            claimToken: TOKEN,
            resolution,
            rationale: "Mengden er lest fra kildelinjen.",
          },
        });
      const accepted = await propose({ action: "accept_unspecified", note: "etter smak" });
      expect(accepted).toMatchObject({ ok: false, code: "source_states_quantity" });
      expect(JSON.stringify(accepted)).toContain(sourceLine);
      // Et anslag som ikke er kildens mengde, avvises også.
      expect(
        await propose({ action: "set_quantity", displayQuantity: 50, displayUnit: "ml" }),
      ).toMatchObject({ ok: false });
      expect(
        await propose({ action: "set_quantity", displayQuantity: millilitres, displayUnit: "ml" }),
      ).toMatchObject(found ? { ok: true, data: { action: "set_quantity" } } : { ok: false });
    },
  );

  it("finner regelen når den er avgrenset med slug og linjen bærer fil-id-en (ADR 0184)", async () => {
    const { ports, claim, resolveOne } = setup();
    const withRules = {
      ...ports,
      content: {
        ...ports.content,
        // Databasen har UUID-en importen ga fil-id-en `ing-chili`, ikke fil-id-en selv.
        listIngredients: async () => [
          {
            id: createFixtureIdToUuidMapper()("ing-chili"),
            slug: "chili",
            canonicalName: "Chili",
            category: "annet",
          },
        ],
      } as unknown as typeof ports.content,
      clarifications: {
        list: async ({ statuses }: { statuses: string[] }) =>
          [
            {
              id: "6f1c1e4a-1d2b-4c3d-8e9f-0a1b2c3d4e5f",
              status: "decided",
              title: "Krydder etter smak",
              answer: "Tillat uten mengde.",
              options: [
                { label: "Uten mengde", consequence: "Står.", grants: ["accept_unspecified"] },
              ],
              chosenOption: 0,
              scope: { ingredients: ["chili"], taskKinds: ["resolve_recipe_issue"] },
            } as unknown as Clarification,
          ].filter((rule) => statuses.includes(rule.status)),
      } as unknown as ClarificationPort,
    };
    await dispatch(withRules, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
    const task = resolveOne("issue-q-line8");
    claim(task.id);
    expect(
      await dispatch(withRules, KEY_FOR.kunnskap, {
        action: "resolve_recipe_issue",
        input: {
          taskId: task.id,
          claimToken: TOKEN,
          resolution: { action: "accept_unspecified" },
          rationale: "Regelen for chili etter smak gir lov til å stå uten mengde.",
        },
      }),
    ).toMatchObject({ ok: true, data: { action: "accept_unspecified" } });
  });

  it("avviser ulovlige handlinger: avvis på blokkerende problem, ukjente felt", async () => {
    const { ports, claim, resolveOne } = setup();
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
    const task = resolveOne("issue-q-line8");
    claim(task.id);
    expect(
      await dispatch(ports, KEY_FOR.kunnskap, {
        action: "resolve_recipe_issue",
        input: {
          taskId: task.id,
          claimToken: TOKEN,
          resolution: { action: "dismiss" },
          rationale: RATIONALE,
        },
      }),
    ).toMatchObject({ ok: false, code: "invalid_action" });
    expect(
      await dispatch(ports, KEY_FOR.kunnskap, {
        action: "resolve_recipe_issue",
        input: {
          taskId: task.id,
          claimToken: TOKEN,
          resolution: { action: "enter_data", value: 3 },
          rationale: RATIONALE,
        },
      }),
    ).toMatchObject({ ok: false, code: "invalid_input" });
  });

  it("standardporsjon etter regel: koden regner ut mengden fra kilden (ADR 0184 pkt. 8)", async () => {
    const { ports, claim, resolveOne, tasks } = setup({
      ingredientId: "ing-loff",
      name: "Loff",
      note: "til servering",
      optional: false,
    });
    const rule = {
      id: "de91d7cf-0b93-4d6b-8b90-d6e2e870ae71",
      status: "decided",
      title: "Tilbehør til servering",
      answer: "Fast mengde per porsjon.",
      options: [
        { label: "Forslag", consequence: "Fjernes." },
        {
          label: "Fast mengde",
          consequence: "Én porsjon per person.",
          grants: ["standard_portion"],
        },
      ],
      chosenOption: 1,
      scope: { ingredients: ["ing-loff"], taskKinds: ["resolve_recipe_issue"] },
    } as unknown as Clarification;
    const withPortion = (rules: Clarification[], facts: boolean) => ({
      ...ports,
      recipeIssues: {
        ...ports.recipeIssues,
        portionMassFacts: async () =>
          facts ? { gramPerCountedUnit: { skive: 40 }, sourceFoodName: "Loff, kjøpt" } : null,
      },
      clarifications: {
        list: async ({ statuses }: { statuses: string[] }) =>
          rules.filter((item) => statuses.includes(item.status)),
      } as unknown as ClarificationPort,
    });
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
    const task = resolveOne("issue-q-line8");
    claim(task.id);
    const propose = (target: ReturnType<typeof withPortion>, grams: number) =>
      dispatch(target, KEY_FOR.kunnskap, {
        action: "resolve_recipe_issue",
        input: {
          taskId: task.id,
          claimToken: TOKEN,
          resolution: { action: "set_quantity", displayQuantity: grams, displayUnit: "g" },
          rationale: "Regelen gir én skive loff per person.",
        },
      });
    // Uten regel, uten tillatelse på valgt svar, eller uten kilde: fortsatt et anslag.
    expect(await propose(withPortion([], true), 160)).toMatchObject({
      code: "quantity_not_in_source",
    });
    expect(await propose(withPortion([{ ...rule, chosenOption: 0 }], true), 160)).toMatchObject({
      code: "quantity_not_in_source",
    });
    expect(await propose(withPortion([rule], false), 160)).toMatchObject({
      code: "quantity_not_in_source",
    });
    // Et annet tall enn kodens avvises, og meldingen oppgir kodens tall.
    const wrong = await propose(withPortion([rule], true), 200);
    expect(wrong).toMatchObject({ ok: false, code: "not_derived_quantity" });
    expect(JSON.stringify(wrong)).toContain("160 g");
    expect(await propose(withPortion([rule], true), 160)).toMatchObject({ ok: true });
    const review = [...tasks.values()].find((item) => item.kind === "quality_check");
    expect(review?.payload).toMatchObject({
      grantingRule: { id: rule.id },
      derivedQuantity: {
        method: "standard_portion",
        grams: 160,
        unitLabel: "skive",
        sourceFoodName: "Loff, kjøpt",
      },
      // Linjen husker mengden per person, så den følger et nytt antall porsjoner (#674).
      resolution: { structuredPayload: { displayQuantity: 160, gramPerServing: 40 } },
    });
  });

  it("ris «til servering» får kildens porsjon på 55 g per person, og bare når kilden har målet (#900)", async () => {
    const rule = {
      id: "797a9a19-0000-4000-8000-000000000000",
      status: "decided",
      title: "Ris til servering",
      answer: "Én standardporsjon per person.",
      options: [{ label: "Ja", consequence: "Anslag.", grants: ["standard_portion"] }],
      chosenOption: 0,
      scope: { ingredients: ["ing-kokt-ris"], taskKinds: ["resolve_recipe_issue"] },
    } as unknown as Clarification;
    const start = async (
      facts: Record<string, unknown> | null,
      rules = [rule],
      note = "til servering",
    ) => {
      const { ports, claim, resolveOne, tasks } = setup(
        { ingredientId: "ing-kokt-ris", name: "Ris", note, optional: false },
        [],
        undefined,
        { servings: 6 },
      );
      const target = {
        ...ports,
        recipeIssues: { ...ports.recipeIssues, portionMassFacts: async () => facts },
        clarifications: {
          list: async ({ statuses }: { statuses: string[] }) =>
            rules.filter((item) => statuses.includes(item.status)),
        } as unknown as ClarificationPort,
      } as typeof ports;
      await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
      const task = resolveOne("issue-q-line8");
      claim(task.id);
      const propose = (grams: number) =>
        dispatch(target, KEY_FOR.kunnskap, {
          action: "resolve_recipe_issue",
          input: {
            taskId: task.id,
            claimToken: TOKEN,
            resolution: { action: "set_quantity", displayQuantity: grams, displayUnit: "g" },
            rationale: "Regelen gir én porsjon tørr ris per person.",
          },
        });
      return { propose, tasks };
    };
    const RICE = {
      densityGramPerMl: 0.8,
      sourceFoodName: "Ris",
      servingPortion: { grams: 55, foodName: "Ris, polert, langkornet, tørr" },
    };
    // 6 personer × 55 g = 330 g, regnet for hånd i #900.
    const { propose, tasks } = await start(RICE);
    // Det som går i selve retten, får ikke porsjonen: mengden må komme fra kilden (#978).
    const partOfDish = await start(RICE, [rule], "etter formstørrelse");
    expect(await partOfDish.propose(330)).toMatchObject({ code: "quantity_not_in_source" });
    const wrong = await propose(400);
    expect(wrong).toMatchObject({ ok: false, code: "not_derived_quantity" });
    expect(JSON.stringify(wrong)).toContain("330 g");
    expect(JSON.stringify(wrong)).toContain("Ris, polert, langkornet, tørr");
    expect(await propose(330)).toMatchObject({ ok: true });
    const review = [...tasks.values()].find((item) => item.kind === "quality_check");
    expect(review?.payload).toMatchObject({
      derivedQuantity: {
        grams: 330,
        unitLabel: "porsjon",
        sourceFoodName: "Ris, polert, langkornet, tørr",
      },
      resolution: {
        structuredPayload: {
          displayQuantity: 330,
          gramPerServing: 55,
          note: "anslått mengde, veid tørr (kilden oppgir ingen), én vanlig porsjon per person; til servering",
        },
      },
    });
    // Brød med lånt skivevekt (#922): 6 personer × 40 g = 240 g, og både kontrolløren og leseren ser lånet.
    const LOAF = "Loff, fint brød (0-25 %), kjøpt";
    const lent = await start({
      sourceFoodName: "Challah",
      gramPerCountedUnit: { skive: 40 },
      sliceStandIn: LOAF,
    });
    expect(JSON.stringify(await lent.propose(200))).toContain("(lånt vekt)");
    expect(await lent.propose(240)).toMatchObject({ ok: true });
    const lentReview = [...lent.tasks.values()].find((item) => item.kind === "quality_check");
    expect(lentReview?.payload).toMatchObject({
      derivedQuantity: { unitLabel: "skive", sourceFoodName: LOAF, borrowedWeight: true },
      resolution: {
        structuredPayload: {
          gramPerServing: 40,
          note: expect.stringContaining(`vekten er lånt fra «${LOAF}»`),
        },
      },
    });
    const missing = { ok: false, code: "quantity_not_in_source" };
    expect(await (await start(RICE, [])).propose(330)).toMatchObject(missing);
    expect(await (await start({ ...RICE, servingPortion: undefined })).propose(330)).toMatchObject(
      missing,
    );
  });

  it("standardporsjon venter til et anslått antall porsjoner er godkjent (#674)", async () => {
    const rule = {
      id: "de91d7cf-0b93-4d6b-8b90-d6e2e870ae71",
      status: "decided",
      title: "Tilbehør til servering",
      answer: "Fast mengde per porsjon.",
      options: [{ label: "Fast", consequence: "Én per person.", grants: ["standard_portion"] }],
      chosenOption: 0,
      scope: { ingredients: ["ing-loff"], taskKinds: ["resolve_recipe_issue"] },
    } as unknown as Clarification;
    const propose = async (origin: Partial<RecipeIssueRecipe>) => {
      const { ports, claim, resolveOne } = setup(
        { ingredientId: "ing-loff", name: "Loff", note: "til servering", optional: false },
        [],
        undefined,
        origin,
      );
      const withRule = {
        ...ports,
        recipeIssues: {
          ...ports.recipeIssues,
          portionMassFacts: async () => ({
            gramPerCountedUnit: { skive: 40 },
            sourceFoodName: "Loff, kjøpt",
          }),
        },
        clarifications: { list: async () => [rule] } as unknown as ClarificationPort,
      };
      await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
      const task = resolveOne("issue-q-line8");
      claim(task.id);
      return dispatch(withRule, KEY_FOR.kunnskap, {
        action: "resolve_recipe_issue",
        input: {
          taskId: task.id,
          claimToken: TOKEN,
          resolution: { action: "set_quantity", displayQuantity: 160, displayUnit: "g" },
          rationale: "Regelen gir én skive loff per person.",
        },
      });
    };
    expect(await propose({ servingsNotInSource: true })).toMatchObject({
      code: "reference_unsettled",
    });
    expect(
      await propose({ servingsNotInSource: true, servingsEstimateApproved: true }),
    ).toMatchObject({ ok: true });
  });

  it("anslått antall porsjoner lagres først etter kontroll, og kan ikke avvises bort (#674)", async () => {
    const { ports, claim, resolveOne, tasks, recorded } = setup({}, [], [SERVINGS], {
      servingsNotInSource: true,
    });
    expect(agentActionsForIssue(SERVINGS)).toEqual(["set_servings", "requeue"]);
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
    const task = resolveOne(SERVINGS.issueId);
    claim(task.id);
    const propose = (servings: number) =>
      dispatch(ports, KEY_FOR.kunnskap, {
        action: "resolve_recipe_issue",
        input: {
          taskId: task.id,
          claimToken: TOKEN,
          resolution: { action: "set_servings", servings },
          rationale: "Hele retten er 1000 g og 600 kcal, som er en vanlig forrett til fire.",
        },
      });
    expect(await propose(2.5)).toMatchObject({ ok: false, code: "invalid_input" });
    expect(await propose(4)).toMatchObject({ ok: true });
    expect(recorded).toEqual([]);
    const review = [...tasks.values()].find((item) => item.kind === "quality_check")!;
    claim(review.id);
    expect(
      await dispatch(ports, KEY_FOR.kontroll, {
        action: "review_recipe_issue",
        input: { taskId: review.id, claimToken: TOKEN, verdict: "approve", reason: REASON },
      }),
    ).toMatchObject({ ok: true });
    expect(recorded).toMatchObject([
      { issueId: SERVINGS.issueId, action: "set_servings", structuredPayload: { servings: 4 } },
    ]);
  });

  it("vurderingen av porsjonen lagres først etter kontroll, og versjonen av referansene settes ikke av agenten", async () => {
    const { ports, claim, resolveOne, tasks, recorded } = setup({}, [], [PORTIONS]);
    expect(agentActionsForIssue(PORTIONS)).toEqual(["set_portions"]);
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
    const task = resolveOne(PORTIONS.issueId);
    claim(task.id);
    const decision = {
      review: { servings: 4, reason: "En vanlig middag.", certainty: "høy" },
      completeFor: ["middag"],
    };
    const propose = (review: object) =>
      dispatch(ports, KEY_FOR.kunnskap, {
        action: "resolve_recipe_issue",
        input: {
          taskId: task.id,
          claimToken: TOKEN,
          resolution: { action: "set_portions", ...decision, review },
          rationale: "2400 kcal på fire er 600 kcal, midt i rammen for middag.",
        },
      });
    expect(
      await propose({ ...decision.review, reference: "portion-reference@9.0.0" }),
    ).toMatchObject({ ok: false, code: "invalid_input" });
    expect(await propose(decision.review)).toMatchObject({ ok: true });
    expect(recorded).toEqual([]);
    const review = [...tasks.values()].find((item) => item.kind === "quality_check")!;
    claim(review.id);
    await dispatch(ports, KEY_FOR.kontroll, {
      action: "review_recipe_issue",
      input: { taskId: review.id, claimToken: TOKEN, verdict: "approve", reason: REASON },
    });
    expect(recorded).toMatchObject([
      { issueId: PORTIONS.issueId, action: "set_portions", structuredPayload: decision },
    ]);
  });

  it("relativ mengde etter regel: koden regner ut fra den andre linjens vekt (ADR 0184 pkt. 9)", async () => {
    const { ports, claim, resolveOne, tasks } = setup({
      ingredientId: "ing-mozzarella",
      name: "Mozzarella",
      note: "ca. ¾ av tomatens vekt",
      optional: false,
    });
    const rule = {
      id: "52df4004-7bdd-4aa5-8b19-b84d60671f14",
      status: "decided",
      title: "Relative mengder",
      answer: "La systemet regne ut.",
      options: [
        { label: "Regn ut", consequence: "Systemet regner ut.", grants: ["relative_quantity"] },
        { label: "Redaktør", consequence: "Redaktøren setter." },
      ],
      chosenOption: 0,
      scope: { ingredients: ["ing-mozzarella"], taskKinds: ["resolve_recipe_issue"] },
    } as unknown as Clarification;
    const tomato = {
      position: 1,
      ingredientId: "ing-mvt-tomat",
      name: "Tomat",
      displayQuantity: 1,
      displayUnit: "stk",
      countedUnit: null,
      note: "middels stor",
      optional: false,
      unspecifiedQuantity: false,
      section: null,
    };
    // En annen linje med vekt, som teksten ikke viser til.
    const cucumber = {
      ...tomato,
      position: 2,
      ingredientId: "ing-mvt-agurk",
      name: "Agurk",
      note: null,
    };
    const base = ports.recipeIssues!;
    // Åpne problemer på linjene; tomatlinjen er avklart til å begynne med.
    let lineIssues: Array<{
      issueId: string;
      linePosition: number;
      kind: "ill_defined_quantity";
      decidedAction: "set_quantity" | null;
    }> = [];
    const withRules = (rules: Clarification[]) => ({
      ...ports,
      recipeIssues: {
        ...base,
        getIssue: async (issueId: string) => {
          const found = await base.getIssue(issueId);
          return found && "issue" in found
            ? {
                ...found,
                recipe: {
                  ...found.recipe,
                  ingredients: [tomato, cucumber, ...found.recipe.ingredients],
                },
              }
            : found;
        },
        portionMassFacts: async (line: { ingredientId: string }) =>
          line.ingredientId === "ing-mvt-tomat"
            ? { gramPerPiece: 95, sourceFoodName: "Tomat, rå" }
            : line.ingredientId === "ing-mvt-agurk"
              ? { gramPerPiece: 200, sourceFoodName: "Agurk, rå" }
              : null,
        openLineIssues: async () => lineIssues,
      },
      clarifications: {
        list: async ({ statuses }: { statuses: string[] }) =>
          rules.filter((item) => statuses.includes(item.status)),
      } as unknown as ClarificationPort,
    });
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
    const task = resolveOne("issue-q-line8");
    claim(task.id);
    const propose = (target: ReturnType<typeof withRules>, grams: number, relativeTo?: number) =>
      dispatch(target, KEY_FOR.kunnskap, {
        action: "resolve_recipe_issue",
        input: {
          taskId: task.id,
          claimToken: TOKEN,
          resolution: {
            action: "set_quantity",
            displayQuantity: grams,
            displayUnit: "g",
            ...(relativeTo !== undefined ? { relativeToPosition: relativeTo } : {}),
          },
          rationale: "Mozzarella er ¾ av tomatens vekt.",
        },
      });
    expect(await propose(withRules([]), 71, 1)).toMatchObject({ code: "quantity_not_in_source" });
    // Linjen kan ikke være relativ til seg selv, og ikke til en annen linje enn teksten viser til.
    expect(await propose(withRules([rule]), 71, 8)).toMatchObject({
      code: "quantity_not_in_source",
    });
    expect(await propose(withRules([rule]), 150, 2)).toMatchObject({
      code: "quantity_not_in_source",
    });
    const wrong = await propose(withRules([rule]), 80, 1);
    expect(wrong).toMatchObject({ ok: false, code: "not_derived_quantity" });
    expect(JSON.stringify(wrong)).toContain("71 g");
    // Tomatlinjen har selv et åpent mengdeproblem: andelen kan ikke regnes fra den ennå.
    lineIssues = [
      {
        issueId: "issue-tomat",
        linePosition: 1,
        kind: "ill_defined_quantity",
        decidedAction: null,
      },
    ];
    expect(await propose(withRules([rule]), 71, 1)).toMatchObject({
      ok: false,
      code: "reference_unsettled",
    });
    lineIssues = [];
    expect(await propose(withRules([rule]), 71, 1)).toMatchObject({ ok: true });
    const review = [...tasks.values()].find((item) => item.kind === "quality_check");
    expect(review?.payload).toMatchObject({
      grantingRule: { id: rule.id },
      derivedQuantity: { method: "relative_quantity", grams: 71, factor: 0.75, referenceGrams: 95 },
      // Hvilken linje mengden er regnet fra, lagres ikke på linjen.
      resolution: { structuredPayload: { displayQuantity: 71, displayUnit: "g" } },
    });
    expect(JSON.stringify(review?.payload)).not.toContain('relativeToPosition":1,"displayQuantity');

    // Får tomatlinjen en lagret, ikke innført mengde før kontrollen, er forslaget utdatert.
    lineIssues = [
      {
        issueId: "issue-tomat",
        linePosition: 1,
        kind: "ill_defined_quantity",
        decidedAction: "set_quantity",
      },
    ];
    claim(review!.id);
    expect(
      await dispatch(withRules([rule]), KEY_FOR.kontroll, {
        action: "review_recipe_issue",
        input: { taskId: review!.id, claimToken: TOKEN, verdict: "approve", reason: REASON },
      }),
    ).toMatchObject({ ok: true, data: { verdict: "stale" } });
  });

  it("olje til frityr etter regel: koden regner ut opptaket fra studien for retten (ADR 0184 pkt. 11)", async () => {
    const { ports, claim, resolveOne, tasks } = setup({
      ingredientId: "ing-mvt-solsikkeolje",
      name: "Solsikkeolje",
      note: "til frityrsteking (solsikke- eller maisolje)",
      optional: false,
    });
    const rule = {
      id: "fe7a3524-19d2-4e9d-a076-b52bd40a2bff",
      status: "decided",
      title: "Hvor mye olje regner vi med når noe stekes i frityr?",
      answer: "Kildebelagt opptak.",
      options: [
        {
          label: "Kildebelagt opptak",
          consequence: "Koden regner ut.",
          grants: ["frying_oil_uptake"],
        },
        { label: "Tillat uten mengde", consequence: "Ingen mengde." },
      ],
      chosenOption: 0,
      scope: { ingredients: ["ing-mvt-solsikkeolje"], taskKinds: ["resolve_recipe_issue"] },
    } as unknown as Clarification;
    const other = {
      displayUnit: "g",
      countedUnit: null,
      note: null,
      optional: false,
      unspecifiedQuantity: false,
      section: null,
    };
    const chickpeas = {
      ...other,
      position: 0,
      ingredientId: "ing-mvt-kikerter",
      name: "Kikerter",
      displayQuantity: 480,
    };
    const flour = {
      ...other,
      position: 1,
      ingredientId: "ing-mvt-hvetemel",
      name: "Hvetemel",
      displayQuantity: 6,
      displayUnit: "ss",
    };
    const pita = {
      ...other,
      position: 2,
      ingredientId: "ing-mvt-pitabrod",
      name: "Pitabrød",
      displayQuantity: null,
      displayUnit: null,
      note: "til servering",
      unspecifiedQuantity: true,
    };
    const sesame = {
      ...pita,
      position: 3,
      ingredientId: "ing-sesamfro",
      name: "Sesamfrø",
      note: null,
      optional: true,
    };
    const base = ports.recipeIssues!;
    let title = "Falafel";
    let sauce = false;
    let sourceLines: string[] | null = ["2 cups chickpeas", "Vegetable oil, for deep frying"];
    let lineIssues: Array<{
      issueId: string;
      linePosition: number;
      kind: "ill_defined_quantity" | "optional_ingredient";
      decidedAction: null;
    }> = [];
    const target = {
      ...ports,
      recipeIssues: {
        ...base,
        getIssue: async (issueId: string) => {
          const found = await base.getIssue(issueId);
          return found && "issue" in found
            ? {
                ...found,
                recipe: {
                  ...found.recipe,
                  title,
                  ingredients: [
                    chickpeas,
                    flour,
                    pita,
                    sesame,
                    ...found.recipe.ingredients,
                    ...(sauce
                      ? [{ ...chickpeas, position: 9, name: "Tahini", section: "Tahinisaus" }]
                      : []),
                  ],
                },
              }
            : found;
        },
        // 6 ss hvetemel = 90 ml × 0,55 g/ml = 49,5 g → 50 g; pitabrød telles ikke (til servering).
        portionMassFacts: async (line: { ingredientId: string }) =>
          line.ingredientId === "ing-mvt-hvetemel"
            ? { densityGramPerMl: 0.55, sourceFoodName: "Hvetemel, siktet" }
            : line.ingredientId === "ing-mvt-kikerter"
              ? { densityGramPerMl: 0.8, sourceFoodName: "Kikerter, tørre" }
              : null,
        openLineIssues: async () => lineIssues,
        sourceIngredientLines: async () => sourceLines,
      },
      clarifications: {
        list: async ({ statuses }: { statuses: string[] }) =>
          [rule].filter((item) => statuses.includes(item.status)),
      } as unknown as ClarificationPort,
    };
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
    const task = resolveOne("issue-q-line8");
    claim(task.id);
    const propose = (grams: number) =>
      dispatch(target, KEY_FOR.kunnskap, {
        action: "resolve_recipe_issue",
        input: {
          taskId: task.id,
          claimToken: TOKEN,
          resolution: { action: "set_quantity", displayQuantity: grams, displayUnit: "g" },
          rationale: "Olje tatt opp ved frityrsteking, etter regelen.",
        },
      });
    // 0,2396 × (480 + 50) g = 127 g.
    const wrong = await propose(150);
    expect(wrong).toMatchObject({ ok: false, code: "not_derived_quantity" });
    expect(JSON.stringify(wrong)).toContain("127 g");
    // Kilden oppgir selv oljen til steking: kildens mengde gjelder, ikke et utregnet opptak.
    sourceLines = ["2 cups chickpeas", "½ cup vegetable oil (sunflower or corn oil) for frying"];
    expect(await propose(127)).toMatchObject({ code: "source_states_quantity" });
    // Kildelinjene kan ikke leses: vent (fail closed).
    sourceLines = null;
    expect(await propose(127)).toMatchObject({ code: "quantity_not_in_source" });
    sourceLines = ["2 cups chickpeas", "Vegetable oil, for deep frying"];
    // Ingen godkjent studie for retten: ingen mengde.
    title = "Pommes frites";
    expect(await propose(127)).toMatchObject({ code: "quantity_not_in_source" });
    title = "Falafel";
    // En egen sausseksjon: koden kan ikke vite hva som stekes.
    sauce = true;
    expect(await propose(127)).toMatchObject({ code: "quantity_not_in_source" });
    sauce = false;
    // En linje som stekes, har selv et åpent mengdeproblem: vent.
    lineIssues = [
      { issueId: "issue-mel", linePosition: 1, kind: "ill_defined_quantity", decidedAction: null },
    ];
    expect(await propose(127)).toMatchObject({ code: "reference_unsettled" });
    // En valgfri linje teller ikke, men et åpent problem der kan gjøre den til noe som stekes: vent.
    lineIssues = [
      { issueId: "issue-sesam", linePosition: 3, kind: "optional_ingredient", decidedAction: null },
    ];
    expect(await propose(127)).toMatchObject({ code: "reference_unsettled" });
    // Pitabrød til servering teller ikke, men et åpent problem der kan endre hva som stekes: vent.
    lineIssues = [
      { issueId: "issue-pita", linePosition: 2, kind: "ill_defined_quantity", decidedAction: null },
    ];
    expect(await propose(127)).toMatchObject({ code: "reference_unsettled" });
    lineIssues = [];
    expect(await propose(127)).toMatchObject({ ok: true });
    const review = [...tasks.values()].find((item) => item.kind === "quality_check");
    expect(review?.payload).toMatchObject({
      grantingRule: { id: rule.id },
      derivedQuantity: {
        method: "frying_oil_uptake",
        grams: 127,
        friedGrams: 530,
        oilFraction: 0.2396,
        basis: "fried",
        sourceId: "src-angor-2023-falafel",
        dependsOnPositions: [0, 1, 2, 3],
      },
    });
  });

  it("frityr med en lignende rett som stedfortreder: bare råvaren teller, og leseren ser anslaget (#751)", async () => {
    const line = (position: number, ingredientId: string, name: string) => ({
      position,
      ingredientId,
      name,
      displayQuantity: 178,
      displayUnit: "ml" as const,
      countedUnit: null,
      note: null,
      optional: false,
      unspecifiedQuantity: false,
      section: null,
    });
    const start = async (sweetPotatoes: RecipeIssueRecipe["ingredients"]) => {
      const { ports, claim, resolveOne, tasks } = setup(
        {
          ingredientId: "ing-mvt-rapsolje",
          name: "Rapsolje",
          note: "til frityrsteking",
          optional: false,
        },
        [...sweetPotatoes, line(1, "ing-lonnesirup", "Lønnesirup")],
        undefined,
        { title: "Søtpotetfries med lønnesirup" },
      );
      const rule = {
        id: "57c79a60-8403-4158-b39d-b657eef6bcf1",
        status: "decided",
        title: "Skal regelen om olje i frityrstekt mat gjelde alle oljer?",
        answer: "Ja, all frityrolje.",
        options: [{ label: "Ja", consequence: "Alle.", grants: ["frying_oil_uptake"] }],
        chosenOption: 0,
        scope: { ingredients: ["ing-mvt-rapsolje"], taskKinds: ["resolve_recipe_issue"] },
      } as unknown as Clarification;
      const target = {
        ...ports,
        recipeIssues: {
          ...ports.recipeIssues!,
          // Matvaretabellen: én søtpotet veier 130 g. Sirupen har ingen vekt og skal ikke trenge en.
          portionMassFacts: async (item: { ingredientId: string }) =>
            item.ingredientId === "ing-mvt-sotpotet"
              ? { gramPerPiece: 130, sourceFoodName: "Søtpotet, rå" }
              : null,
          openLineIssues: async () => [],
          sourceIngredientLines: async () => ["4 sweet potatoes, julienned", "Oil for deep frying"],
        },
        clarifications: {
          list: async ({ statuses }: { statuses: string[] }) =>
            [rule].filter((item) => statuses.includes(item.status)),
        } as unknown as ClarificationPort,
      };
      await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
      const task = resolveOne("issue-q-line8");
      claim(task.id);
      const propose = (grams: number) =>
        dispatch(target, KEY_FOR.kunnskap, {
          action: "resolve_recipe_issue",
          input: {
            taskId: task.id,
            claimToken: TOKEN,
            resolution: { action: "set_quantity", displayQuantity: grams, displayUnit: "g" },
            rationale: "Olje tatt opp ved frityrsteking, etter regelen.",
          },
        });
      return { propose, tasks };
    };
    const sweetPotato = {
      ...line(0, "ing-mvt-sotpotet", "Søtpotet"),
      displayQuantity: 4,
      displayUnit: "stk" as const,
    };
    const { propose, tasks } = await start([sweetPotato]);
    // 4 × 130 g × 7,5 g per 100 g rå = 39 g. Med andelen i ferdig vare (16,2 %) ville det blitt 84 g.
    const wrong = await propose(84);
    expect(wrong).toMatchObject({ ok: false, code: "not_derived_quantity" });
    expect(JSON.stringify(wrong)).toContain(
      "39 g (7.5 g olje per 100 g rå vare × 520 g som stekes (Søtpotet); stedfortreder: pommes frites",
    );
    expect(await propose(39)).toMatchObject({ ok: true });
    const review = [...tasks.values()].find((item) => item.kind === "quality_check");
    expect(review?.payload).toMatchObject({
      resolution: {
        structuredPayload: { note: "anslått mengde ut fra pommes frites; til frityrsteking" },
      },
      derivedQuantity: {
        method: "frying_oil_uptake",
        grams: 39,
        basis: "raw",
        standIn: "pommes frites",
        sourceId: "src-matvaretabellen",
        friedLines: [{ position: 0, name: "Søtpotet", grams: 520 }],
        notCounted: ["Lønnesirup"],
      },
    });
    expect(review?.payload.derivedQuantity).not.toHaveProperty("assumption");

    // Mangler råvaren, eller er den valgfri, gjelder ikke tallet.
    for (const lines of [[], [{ ...sweetPotato, optional: true }]]) {
      expect(await (await start(lines)).propose(39)).toMatchObject({
        code: "quantity_not_in_source",
      });
    }
  });

  it("en mengde som ikke står i oppskriftens tekst, er et anslag og avvises", async () => {
    const { ports, claim, resolveOne, tasks } = setup();
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
    const task = resolveOne("issue-q-line8");
    claim(task.id);
    const guessed = await dispatch(ports, KEY_FOR.kunnskap, {
      action: "resolve_recipe_issue",
      input: {
        taskId: task.id,
        claimToken: TOKEN,
        resolution: { action: "set_quantity", displayQuantity: 1, displayUnit: "stk" },
        rationale: "En hel chili er vanlig i gazpacho.",
      },
    });
    expect(guessed).toMatchObject({ ok: false, code: "quantity_not_in_source" });
    expect([...tasks.values()].some((item) => item.kind === "quality_check")).toBe(false);
  });

  it("en linje uten vekt løses bare med en vekt fra kilden, aldri med samme mengde eller et anslag (#582)", async () => {
    const weightIssue = (sourceLine: string): RecipeIssueView => ({
      ...issue("issue-vekt", "missing_weight"),
      context: { sourceLine },
    });
    expect(agentActionsForIssue(weightIssue(""))).toEqual([
      "set_quantity",
      "link_subrecipe",
      "requeue",
    ]);

    const propose = async (
      sourceLine: string,
      resolution: { displayQuantity: number; displayUnit: string } | { action: "requeue" },
      facts: { densityGramPerMl?: number; gramPerPiece?: number } | null = null,
      stillMissing?: number[] | null,
    ) => {
      const { ports, claim, resolveOne } = setup(
        {
          ingredientId: "ing-spinat",
          name: "Spinat",
          displayQuantity: 1,
          displayUnit: "stk",
          countedUnit: "pakke",
          note: null,
          optional: false,
          unspecifiedQuantity: false,
        },
        [],
        [weightIssue(sourceLine)],
      );
      const target = {
        ...ports,
        recipeIssues: {
          ...ports.recipeIssues,
          portionMassFacts: async () => (facts ? { ...facts, sourceFoodName: "Spinat" } : null),
          ...(stillMissing !== undefined
            ? { unresolvedWeightPositions: async () => stillMissing && new Set(stillMissing) }
            : {}),
        },
      };
      await dispatch(target, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
      const task = resolveOne("issue-vekt");
      claim(task.id);
      return dispatch(target, KEY_FOR.kunnskap, {
        action: "resolve_recipe_issue",
        input: {
          taskId: task.id,
          claimToken: TOKEN,
          resolution: { action: "set_quantity", ...resolution },
          rationale: "Mengden er lest av kildelinjen.",
        },
      });
    };

    const rejected = { ok: false, code: "weight_still_missing" };
    // «1 pakke» på nytt gir fortsatt ingen vekt, heller ikke når vekten av ett helt stykke er kjent.
    const onePack = { displayQuantity: 1, displayUnit: "stk" };
    expect(await propose("1 pack of frozen spinach", onePack)).toMatchObject(rejected);
    expect(await propose("1 pack of frozen spinach", onePack, { gramPerPiece: 20 })).toMatchObject(
      rejected,
    );
    // En vekt som ikke står i kilden, er et anslag.
    expect(
      await propose("1 pack of frozen spinach", { displayQuantity: 450, displayUnit: "g" }),
    ).toMatchObject(rejected);
    // Volum i kilden gir bare vekt når tettheten er kjent.
    const volume = { displayQuantity: 200, displayUnit: "ml" };
    expect(await propose("1 pack (200 ml) spinach", volume)).toMatchObject(rejected);
    expect(
      await propose("1 pack (200 ml) spinach", volume, { densityGramPerMl: 0.4 }),
    ).toMatchObject({ ok: true });
    // Kilden oppgir vekten.
    expect(
      await propose("1 pack (300 g) of frozen spinach", {
        displayQuantity: 300,
        displayUnit: "g",
      }),
    ).toMatchObject({ ok: true, data: { action: "set_quantity" } });
    // En ny kjøring hjelper bare når linjen (posisjon 8) har fått vekt siden sist.
    const requeue = { action: "requeue" } as const;
    const source = "1 pack of frozen spinach";
    expect(await propose(source, requeue, null, [8])).toMatchObject(rejected);
    expect(await propose(source, requeue, null, null)).toMatchObject(rejected);
    expect(await propose(source, requeue)).toMatchObject(rejected);
    expect(await propose(source, requeue, null, [3])).toMatchObject({
      ok: true,
      data: { action: "requeue" },
    });
  });

  describe("«1 pakke» etter regel: vekten av en vanlig norsk pakke (ADR 0184 pkt. 12)", () => {
    const rule = {
      id: "0b6c7a1e-58d5-4f0e-9d0b-2f4f0f6f5a11",
      status: "decided",
      title: "Vekt når kilden bare sier «1 pakke»",
      answer: "Vanlig norsk pakke.",
      options: [
        { label: "Vanlig norsk pakke", consequence: "Fra varen.", grants: ["package_weight"] },
        { label: "Spør hver gang", consequence: "Venter." },
      ],
      chosenOption: 0,
      scope: { taskKinds: ["resolve_recipe_issue"] },
    } as unknown as Clarification;
    const FROZEN: PackageWeightLookup = {
      weight: { ok: true, grams: 450, kind: "contents" },
      product: { name: "Spinat hakket 450g", ean: "7035620025716", store: "KIWI" },
    };

    async function start(
      options: {
        rules?: Clarification[];
        sourceLine?: string;
        countedUnit?: string | null;
        lookup?: PackageWeightLookup | null;
      } = {},
    ) {
      const {
        rules = [rule],
        sourceLine = "2 packs of frozen spinach",
        countedUnit = "pakke",
      } = options;
      let lookup = options.lookup === undefined ? FROZEN : options.lookup;
      const requests: PackageWeightRequest[] = [];
      const base = setup(
        {
          ingredientId: "ing-spinat",
          name: "Spinat",
          displayQuantity: 2,
          displayUnit: "stk",
          countedUnit,
          note: "eller fersk spinat",
          optional: false,
          unspecifiedQuantity: false,
          sourceLines: [sourceLine],
        },
        [],
        [{ ...issue("issue-vekt", "missing_weight"), context: { sourceLine } }],
      );
      const ports = {
        ...base.ports,
        recipeIssues: {
          ...base.ports.recipeIssues,
          packageWeight: async (request: PackageWeightRequest) => {
            requests.push(request);
            return lookup;
          },
        },
        clarifications: {
          list: async ({ statuses }: { statuses: string[] }) =>
            rules.filter((item) => statuses.includes(item.status)),
        } as unknown as ClarificationPort,
      };
      await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
      const task = base.resolveOne("issue-vekt");
      base.claim(task.id);
      const propose = (displayQuantity = 2, displayUnit = "stk", wholeItem?: object) =>
        dispatch(ports, KEY_FOR.kunnskap, {
          action: "resolve_recipe_issue",
          input: {
            taskId: task.id,
            claimToken: TOKEN,
            resolution: {
              action: "set_quantity",
              displayQuantity,
              displayUnit,
              ...(wholeItem ? { wholeItem } : {}),
            },
            rationale: "Kilden sier bare to pakker frossen spinat.",
          },
        });
      const approve = () => {
        const check = [...base.tasks.values()].find((item) => item.kind === "quality_check")!;
        base.claim(check.id);
        return dispatch(ports, KEY_FOR.kontroll, {
          action: "review_recipe_issue",
          input: {
            taskId: check.id,
            claimToken: TOKEN,
            verdict: "approve",
            reason: "Varen er frossen spinat i pakke, som i kilden.",
          },
        });
      };
      return {
        ...base,
        requests,
        propose,
        approve,
        setLookup: (next: PackageWeightLookup | null) => {
          lookup = next;
        },
      };
    }

    it("koden henter vekten, viser den i notatet og oppgir varen til kontrolløren", async () => {
      const { propose, approve, tasks, recorded } = await start();
      expect(await propose()).toMatchObject({ ok: true });
      const check = [...tasks.values()].find((item) => item.kind === "quality_check");
      expect(check?.payload).toMatchObject({
        grantingRule: { id: rule.id },
        derivedQuantity: {
          method: "package_weight",
          grams: 900,
          gramsPerPackage: 450,
          product: { name: "Spinat hakket 450g", ean: "7035620025716" },
        },
      });
      expect(await approve()).toMatchObject({ ok: true, data: { verdict: "approve" } });
      expect(recorded[0]?.structuredPayload).toEqual({
        displayQuantity: 2,
        displayUnit: "stk",
        canonicalQuantity: 900,
        canonicalUnit: "g",
        countedUnit: "pakke",
        note: "vanlig norsk pakke, 450 g; eller fersk spinat",
      });
    });

    it("uten regel, i en annen beholder eller med et annet tall er linjen fortsatt uten vekt", async () => {
      const missing = { ok: false, code: "weight_still_missing" };
      expect(await (await start({ rules: [] })).propose()).toMatchObject(missing);
      expect(
        await (await start({ rules: [{ ...rule, chosenOption: 1 }] })).propose(),
      ).toMatchObject(missing);
      expect(await (await start({ countedUnit: "potte" })).propose()).toMatchObject(missing);
      expect(await (await start({ countedUnit: "bunt" })).propose()).toMatchObject(missing);
      expect(await (await start()).propose(900, "g")).toMatchObject(missing);
      expect(await (await start()).propose(3)).toMatchObject(missing);
    });

    describe("hele salgsenheter: «1 brød» (pkt. 14)", () => {
      const wholeItemRule = {
        ...rule,
        options: [{ ...rule.options[0]!, grants: ["whole_item_weight"] }, rule.options[1]!],
      } as Clarification;
      const loaves = {
        rules: [wholeItemRule],
        sourceLine: "2 loaves of Italian or French bread, sliced",
        countedUnit: null,
        lookup: {
          weight: { ok: true, grams: 250, kind: "contents" },
          product: { name: "Baguette Fin 250g", ean: "7035620061745", store: "SPAR" },
        },
      } satisfies Parameters<typeof start>[0];
      const wholeItem = { countedUnit: "brød", lookupKey: "7035620061745:renset" };

      it("agenten oppgir enheten og en vare av riktig type; koden henter vekten og sjekker på nytt", async () => {
        const { propose, approve, requests, recorded, setLookup } = await start(loaves);
        expect(await propose(2, "stk", wholeItem)).toMatchObject({ ok: true });
        // Navnet kan variere mellom butikker; koden er den samme.
        setLookup({
          ...loaves.lookup,
          product: { ...loaves.lookup.product, name: "Baguette fin" },
        });
        expect(await approve()).toMatchObject({ ok: true, data: { verdict: "approve" } });
        expect(requests).toEqual([
          { ingredientId: "ing-spinat", ...wholeItem },
          { ingredientId: "ing-spinat", ...wholeItem },
        ]);
        expect(recorded[0]?.structuredPayload).toEqual({
          displayQuantity: 2,
          displayUnit: "stk",
          canonicalQuantity: 500,
          canonicalUnit: "g",
          countedUnit: "brød",
          note: "vanlig norsk brød, 250 g; eller fersk spinat",
        });
      });

      it("enheten må stå i kilden, og regelen for pakker gir ikke lov", async () => {
        const slices = await start({ ...loaves, sourceLine: "2 slices of baguette" });
        expect(await slices.propose(2, "stk", wholeItem)).toMatchObject({
          code: "unit_not_in_source",
        });
        const packageRule = await start({ ...loaves, rules: [rule] });
        expect(await packageRule.propose(2, "stk", wholeItem)).toMatchObject({
          code: "weight_still_missing",
        });
        const pack = await start();
        expect(await pack.propose(2, "stk", { lookupKey: "7035620061745:renset" })).toMatchObject({
          code: "whole_item_not_applicable",
        });
      });
    });

    it("kildens egen vekt går foran", async () => {
      const { propose } = await start({ sourceLine: "2 packs (10 oz each) frozen spinach" });
      expect(await propose()).toMatchObject({ ok: false, code: "source_states_quantity" });
    });

    it("uten butikkvare å hente vekten fra finnes det ingen vekt", async () => {
      const noPrice = await start({
        lookup: { weight: { ok: false, reason: "missing_price" }, product: null },
      });
      expect(await noPrice.propose()).toMatchObject({
        ok: false,
        code: "package_weight_unavailable",
      });
      const unreadable = await start({ lookup: null });
      expect(await unreadable.propose()).toMatchObject({ ok: false, code: "unavailable" });
    });

    it.each<[string, PackageWeightLookup | null]>([
      ["byttet ut", { ...FROZEN, product: { name: "Spinat fersk", ean: "1", store: null } }],
      ["trukket tilbake", { weight: { ok: false, reason: "missing_price" }, product: null }],
      ["ikke lesbar", null],
    ])("er varen %s før kontrollen, lagres ingenting", async (_name, next) => {
      const { propose, approve, setLookup, recorded } = await start();
      await propose();
      setLookup(next);
      expect(await approve()).toMatchObject({ ok: true, data: { verdict: "stale" } });
      expect(recorded).toEqual([]);
    });
  });

  describe("kyllingfilet i stykk og salat som tilbehør etter regel (ADR 0184 pkt. 19, #957)", () => {
    const ruleWith = (grant: string) =>
      ({
        id: "95700000-0000-4000-8000-000000000001",
        status: "decided",
        title: "Når oppskriften ikke oppgir vekt",
        answer: "Ja.",
        options: [{ label: "Ja", consequence: "Vises som anslag.", grants: [grant] }],
        chosenOption: 0,
        scope: { taskKinds: ["resolve_recipe_issue"] },
      }) as unknown as Clarification;

    async function start(
      line: Partial<RecipeIssueRecipe["ingredients"][number]>,
      kind: RecipeIssueView["kind"],
      rules: Clarification[],
      facts: Record<string, unknown> | null,
      origin: Partial<RecipeIssueRecipe> = {},
    ) {
      const base = setup({ optional: false, ...line }, [], [issue("issue-957", kind)], origin);
      const ports = {
        ...base.ports,
        recipeIssues: { ...base.ports.recipeIssues, portionMassFacts: async () => facts },
        clarifications: {
          list: async ({ statuses }: { statuses: string[] }) =>
            rules.filter((item) => statuses.includes(item.status)),
        } as unknown as ClarificationPort,
      } as typeof base.ports;
      await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
      const task = base.resolveOne("issue-957");
      base.claim(task.id);
      const propose = (displayQuantity: number, displayUnit: string) =>
        dispatch(ports, KEY_FOR.kunnskap, {
          action: "resolve_recipe_issue",
          input: {
            taskId: task.id,
            claimToken: TOKEN,
            resolution: { action: "set_quantity", displayQuantity, displayUnit },
            rationale: "Kilden oppgir ingen vekt, og en regel gjelder.",
          },
        });
      const proposed = () =>
        [...base.tasks.values()].find((item) => item.kind === "quality_check")?.payload;
      return { propose, proposed };
    }

    const FILLETS = {
      ingredientId: "ing-kyllingfilet",
      name: "Kyllingfilet",
      displayQuantity: 4,
      displayUnit: "stk",
      note: "brystfileter uten skinn og bein",
      unspecifiedQuantity: false,
      sourceLines: ["4 skinless boneless chicken breast halves, thinly sliced crosswise"],
    };
    const FILLET_FACTS = {
      sourceFoodName: "Kyllingfilet",
      servingPortion: { grams: 195, foodName: "Kylling, filet, uten skinn, rå" },
    };
    const FILLET_RULE = ruleWith("chicken_fillet_weight");

    it("fire kyllingfileter er 4 × 195 = 780 g, og bare vekten er merket som anslag", async () => {
      const { propose, proposed } = await start(
        FILLETS,
        "missing_weight",
        [FILLET_RULE],
        FILLET_FACTS,
      );
      expect(await propose(4, "stk")).toMatchObject({ ok: true });
      expect(proposed()).toMatchObject({
        grantingRule: { id: FILLET_RULE.id },
        derivedQuantity: {
          method: "chicken_fillet_weight",
          grams: 780,
          gramsPerFillet: 195,
          sourceFoodName: "Kylling, filet, uten skinn, rå",
        },
        resolution: {
          structuredPayload: {
            displayQuantity: 4,
            displayUnit: "stk",
            canonicalQuantity: 780,
            canonicalUnit: "g",
            note: "anslått vekt, 195 g per filet; brystfileter uten skinn og bein",
          },
        },
      });
    });

    it("uten regel, for små fileter og for andre varer mangler vekten fortsatt", async () => {
      const missing = { ok: false, code: "weight_still_missing" };
      const propose = async (
        line: object,
        rules = [FILLET_RULE],
        facts: Record<string, unknown> | null = FILLET_FACTS,
        quantity = 4,
      ) =>
        (await start({ ...FILLETS, ...line }, "missing_weight", rules, facts)).propose(
          quantity,
          "stk",
        );
      expect(await propose({}, [])).toMatchObject(missing);
      expect(await propose({}, [ruleWith("standard_portion")])).toMatchObject(missing);
      expect(await propose({ sourceLines: ["4 small chicken breasts"] })).toMatchObject(missing);
      expect(await propose({}, [FILLET_RULE], FILLET_FACTS, 5)).toMatchObject(missing);
      const turkey = { grams: 195, foodName: "Kalkun, bryst, filet, uten skinn, rå" };
      expect(
        await propose({}, [FILLET_RULE], { ...FILLET_FACTS, servingPortion: turkey }),
      ).toMatchObject(missing);
      expect(await propose({}, [FILLET_RULE], null)).toMatchObject(missing);
    });

    it.each([
      "4 (6-ounce) boneless skinless chicken breasts",
      "4 kyllingfileter à 150 g",
      "4 boneless skinless chicken breasts (600 g total)",
    ])("oppgir kilden vekten («%s»), brukes den i stedet for 195 g", async (sourceLine) => {
      const { propose, proposed } = await start(
        { ...FILLETS, note: null, sourceLines: [sourceLine] },
        "missing_weight",
        [FILLET_RULE],
        FILLET_FACTS,
      );
      expect(await propose(4, "stk")).toMatchObject({ ok: false, code: "source_states_quantity" });
      expect(proposed()).toBeUndefined();
    });

    const SALAD = {
      ingredientId: "ing-salat",
      name: "Salat",
      note: "med dressing, til servering",
      sourceLines: ["dressed salad"],
    };
    // Matvaretabellen har bare vekten av en desiliter salat.
    const SALAD_FACTS = { sourceFoodName: "Salat", densityGramPerMl: 0.25 };
    const SALAD_RULE = ruleWith("side_salad_portion");
    const salad = (rules = [SALAD_RULE], line: object = {}, origin = {}) =>
      start({ ...SALAD, ...line }, "ill_defined_quantity", rules, SALAD_FACTS, {
        servings: 2,
        ...origin,
      });

    it("salat til to er 2 × 100 = 200 g, og følger antallet porsjoner", async () => {
      const { propose, proposed } = await salad();
      const wrong = await propose(150, "g");
      expect(wrong).toMatchObject({ ok: false, code: "not_derived_quantity" });
      expect(JSON.stringify(wrong)).toContain("200 g");
      expect(await propose(200, "g")).toMatchObject({ ok: true });
      expect(proposed()).toMatchObject({
        derivedQuantity: {
          method: "side_salad_portion",
          grams: 200,
          gramPerServing: 100,
          sourceId: "src-helsedir-kostrad",
        },
        resolution: {
          structuredPayload: {
            displayQuantity: 200,
            displayUnit: "g",
            gramPerServing: 100,
            note: "anslått mengde (kilden oppgir ingen), én vanlig porsjon per person; med dressing, til servering; porsjonen er fra Helsedirektoratet, og dressingen er ikke regnet med",
          },
        },
      });
    });

    it("salat uten egen regel, til pynt eller med uavklarte porsjoner får ingen mengde", async () => {
      const missing = { ok: false, code: "quantity_not_in_source" };
      expect(await (await salad([])).propose(200, "g")).toMatchObject(missing);
      expect(await (await salad([ruleWith("standard_portion")])).propose(200, "g")).toMatchObject(
        missing,
      );
      expect(await (await salad(undefined, { note: "til pynt" })).propose(200, "g")).toMatchObject(
        missing,
      );
      expect(
        await (await salad(undefined, { name: "Potetsalat" })).propose(200, "g"),
      ).toMatchObject(missing);
      expect(
        await (await salad(undefined, {}, { servingsNotInSource: true })).propose(200, "g"),
      ).toMatchObject({ ok: false, code: "reference_unsettled" });
    });

    describe("kokebanan og svarte bønner ved siden av retten (#1140)", () => {
      const BEANS = {
        ingredientId: "ing-mvt-svarte-bonner",
        name: "Svarte bønner",
        note: "til servering",
        sourceLines: ["black beans"],
      };
      const PLANTAIN = {
        ingredientId: "ing-mvt-kokebanan",
        name: "Kokebanan",
        note: "til servering, moden",
        sourceLines: ["sautéed sliced ripe plantains"],
      };
      const RULE = ruleWith("side_vegetable_portion");
      const side = (line: object = {}, rules = [RULE], origin = {}) =>
        start({ ...BEANS, ...line }, "ill_defined_quantity", rules, null, {
          servings: 7,
          ...origin,
        });

      it.each([BEANS, PLANTAIN])(
        "$name til sju er 7 × 50 = 350 g, ikke noe annet",
        async (line) => {
          const { propose, proposed } = await side(line);
          const wrong = await propose(700, "g");
          expect(wrong).toMatchObject({ ok: false, code: "not_derived_quantity" });
          expect(JSON.stringify(wrong)).toContain("350 g");
          expect(await propose(350, "g")).toMatchObject({ ok: true });
          expect(proposed()).toMatchObject({
            derivedQuantity: {
              method: "side_vegetable_portion",
              grams: 350,
              gramPerServing: 50,
              servings: 7,
              sourceId: "src-helsedir-kostrad",
            },
            resolution: {
              structuredPayload: {
                displayQuantity: 350,
                displayUnit: "g",
                gramPerServing: 50,
                note: `anslått mengde (kilden oppgir ingen), en halv grønnsaksporsjon per person; ${line.note}; porsjonen er fra Helsedirektoratet`,
              },
            },
          });
        },
      );

      it("i selve retten, til pynt, uten regelen eller for andre varer blir det ingen mengde", async () => {
        const missing = { ok: false, code: "quantity_not_in_source" };
        const answer = async (...args: Parameters<typeof side>) =>
          (await side(...args)).propose(350, "g");
        expect(await answer({ note: null })).toMatchObject(missing);
        expect(await answer({ note: "til servering og pynt" })).toMatchObject(missing);
        expect(await answer({}, [])).toMatchObject(missing);
        expect(await answer({}, [SALAD_RULE])).toMatchObject(missing);
        expect(await answer({ name: "Kidneybønner" })).toMatchObject(missing);
        expect(await answer({}, [RULE], { servingsNotInSource: true })).toMatchObject({
          ok: false,
          code: "reference_unsettled",
        });
      });

      it("oppgir kilden mengden, brukes den", async () => {
        const { propose } = await side({ sourceLines: ["1 cup black beans, for serving"] });
        expect(await propose(350, "g")).toMatchObject({
          ok: false,
          code: "source_states_quantity",
        });
      });
    });
  });

  describe("smør og olje til steking i panne eller på brød etter regel (ADR 0184 pkt. 13)", () => {
    const rule = {
      id: "ede46865-07a5-47ef-9493-2158722241b8",
      status: "decided",
      title: "Hvor mye smør eller olje blir med i maten når vi steker i panne?",
      answer: "Regn med fett fra Matvaretabellen.",
      options: [
        { label: "Regn ut", consequence: "Fra tabellen.", grants: ["cooking_fat_estimate"] },
        { label: "Tillat uten mengde", consequence: "Regnes ikke med." },
      ],
      chosenOption: 0,
      scope: {
        ingredients: ["ing-mvt-smor", "ing-mvt-rapsolje"],
        taskKinds: ["resolve_recipe_issue"],
      },
    } as unknown as Clarification;
    type Line = RecipeIssueRecipe["ingredients"][number];
    const line = (position: number, name: string, fields: Partial<Line> = {}): Line => ({
      position,
      ingredientId: `ing-${name.toLowerCase()}`,
      name,
      displayQuantity: null,
      displayUnit: null,
      countedUnit: null,
      note: null,
      optional: false,
      unspecifiedQuantity: false,
      section: null,
      ...fields,
    });
    // Arme riddere: 55 g egg + 60 ml melk × 1,03 g/ml + 3 skiver × 40 g = 55 + 62 + 120 = 237 g.
    const EGG = line(0, "Egg", { displayQuantity: 1, displayUnit: "stk" });
    const MILK = line(1, "Melk", { displayQuantity: 60, displayUnit: "ml" });
    const TOAST = line(2, "Loff", { displayQuantity: 3, displayUnit: "stk", countedUnit: "skive" });
    const VANILLA = line(4, "Vanilje", { displayQuantity: 1, displayUnit: "ts", optional: true });
    const FACTS: Record<string, Record<string, unknown>> = {
      Egg: { gramPerPiece: 55 },
      Melk: { densityGramPerMl: 1.03 },
      Loff: { gramPerCountedUnit: { skive: 40 } },
      Smør: { densityGramPerMl: 0.9, gramPerBreadSlice: 5 },
    };
    type LineIssues = Awaited<ReturnType<NonNullable<RecipeIssuePort["openLineIssues"]>>>;

    async function start(
      options: {
        rules?: Clarification[];
        fat?: Partial<Line>;
        others?: Line[];
        fatPer100Gram?: number | null;
        recipe?: Partial<RecipeIssueRecipe>;
        ingredients?: object[];
      } = {},
    ) {
      const { rules = [rule], others = [EGG, MILK, TOAST, VANILLA], fatPer100Gram = 82 } = options;
      let lineIssues: LineIssues = [];
      const base = setup(
        {
          ingredientId: "ing-mvt-smor",
          name: "Smør",
          note: "til steking; eller margarin",
          optional: false,
          sourceLines: ["Butter or margarine"],
          ...options.fat,
        },
        others,
        undefined,
        options.recipe,
      );
      const { ingredients } = options;
      const ports = {
        ...base.ports,
        ...(ingredients
          ? {
              content: { ...base.ports.content, listIngredients: async () => ingredients as never },
            }
          : {}),
        recipeIssues: {
          ...base.ports.recipeIssues,
          portionMassFacts: async ({ name }: { name: string }) =>
            FACTS[name] ? { ...FACTS[name], sourceFoodName: name } : null,
          openLineIssues: async () => lineIssues,
        },
        gaps: {
          currentNutrition: async () =>
            fatPer100Gram === null
              ? null
              : { values: [{ claim: "", value: fatPer100Gram, unit: "g_fat", basis: "per_100g" }] },
        } as unknown as GapPort,
        clarifications: {
          list: async ({ statuses }: { statuses: string[] }) =>
            rules.filter((item) => statuses.includes(item.status)),
        } as unknown as ClarificationPort,
      };
      await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
      const task = base.resolveOne("issue-q-line8");
      base.claim(task.id);
      const resolve = (resolution: Record<string, unknown>) =>
        dispatch(ports, KEY_FOR.kunnskap, {
          action: "resolve_recipe_issue",
          input: {
            taskId: task.id,
            claimToken: TOKEN,
            resolution,
            rationale: "Skivene dyppes i eggeblandingen og stekes i smøret.",
          },
        });
      const propose = (
        displayQuantity: number,
        cookingFat?: { use: string; positions?: number[] },
      ) =>
        resolve({
          action: "set_quantity",
          displayQuantity,
          displayUnit: "g",
          ...(cookingFat ? { cookingFat } : {}),
        });
      const check = () => [...base.tasks.values()].find((item) => item.kind === "quality_check")!;
      const approve = () => {
        const task = check()!;
        base.claim(task.id);
        return dispatch(ports, KEY_FOR.kontroll, {
          action: "review_recipe_issue",
          input: { taskId: check().id, claimToken: TOKEN, verdict: "approve", reason: REASON },
        });
      };
      const setLineIssues = (next: LineIssues) => {
        lineIssues = next;
      };
      return { ...base, resolve, propose, approve, check, setLineIssues };
    }
    const TOASTED = { use: "pan_frying", positions: [0, 1, 2] };
    const noBasis = { ok: false, code: "quantity_not_in_source" };

    it("koden regner ut smøret, merker det som anslag og viser kontrolløren regnestykket", async () => {
      const { propose, approve, check, recorded } = await start();
      // 237 g × 3 % = 7,11 g fett; / 0,82 = 8,7 g smør.
      const wrong = await propose(15, TOASTED);
      expect(wrong).toMatchObject({ ok: false, code: "not_derived_quantity" });
      expect(JSON.stringify(wrong)).toContain("9 g");
      expect(await propose(9, TOASTED)).toMatchObject({ ok: true });
      expect(check().payload).toMatchObject({
        grantingRule: { id: rule.id },
        derivedQuantity: {
          method: "cooking_fat_estimate",
          use: "pan_frying",
          grams: 9,
          friedGrams: 237,
          fatPer100Gram: 82,
          otherFats: [],
          notCounted: ["Vanilje"],
          dependsOnPositions: [0, 1, 2, 4],
        },
      });
      expect(await approve()).toMatchObject({ ok: true, data: { verdict: "approve" } });
      expect(recorded[0]?.structuredPayload).toEqual({
        displayQuantity: 9,
        displayUnit: "g",
        note: "anslått mengde; til steking; eller margarin",
      });
    });

    it("eggerøre tar opp mer fett", async () => {
      // 3 egg × 55 g = 165 g; × 10 % = 16,5 g fett; / 0,82 = 20,1 g smør.
      const { propose } = await start({ others: [{ ...EGG, displayQuantity: 3 }] });
      expect(await propose(20, { use: "scrambled_eggs", positions: [0] })).toMatchObject({
        ok: true,
      });
    });

    it("fyll som ikke ligger i fettet, regnes ikke med, men vises for kontrolløren", async () => {
      // Osteomelett: 2 egg × 55 g = 110 g; × 3 % = 3,3 g fett; / 0,82 = 4,0 g smør. Osten strøs på toppen.
      const cheese = line(3, "Ost", { displayQuantity: 190, displayUnit: "g" });
      const { propose, check } = await start({ others: [{ ...EGG, displayQuantity: 2 }, cheese] });
      const omelette = { use: "pan_frying", positions: [0] };
      expect(await propose(4, omelette)).toMatchObject({ ok: true });
      expect(check().payload).toMatchObject({
        derivedQuantity: { friedGrams: 110, notCounted: ["Ost"] },
      });
    });

    it("smør på brød er 5 g per skive, bare for fett kilden har målet for", async () => {
      const spread = { use: "bread_spread", positions: [2] };
      const sourceLines = ["3 slices of bread, buttered"];
      const bread = { ...TOAST, sourceLines };
      const butter = await start({ fat: { note: "til brødskiven", sourceLines }, others: [bread] });
      expect(await butter.propose(15, spread)).toMatchObject({ ok: true });
      const oil = { ingredientId: "ing-mvt-rapsolje", name: "Rapsolje" };
      expect(await (await start({ fat: oil })).propose(15, spread)).toMatchObject(noBasis);
      // Et helt brød har ikke et kjent antall skiver.
      const loaf = { ...TOAST, displayQuantity: 1, countedUnit: null };
      expect(await (await start({ others: [loaf] })).propose(5, spread)).toMatchObject(noBasis);
    });

    describe("olje som helles over brød (pkt. 16)", () => {
      const breadRule = {
        ...rule,
        id: "e0431b1b-60be-43fa-97c8-bf3b0e350abe",
        options: [{ label: "8 g", consequence: "Anslag.", grants: ["bread_oil_estimate"] }],
        scope: { ingredients: ["ing-mvt-olivenolje"], taskKinds: ["resolve_recipe_issue"] },
      } as unknown as Clarification;
      const oil = {
        ingredientId: "ing-mvt-olivenolje",
        name: "Olivenolje",
        note: "til ringling",
        sourceLines: ["Extra-virgin olive oil"],
      };
      // Bruschetta: ett brød på 250 g, satt i oppskriften fra butikkvaren (pkt. 14).
      const loaf = line(0, "Loff", {
        displayQuantity: 1,
        displayUnit: "stk",
        countedUnit: "brød",
        canonicalGrams: 250,
      });
      const garlic = line(1, "Hvitløk", { displayQuantity: 0.5, displayUnit: "stk" });
      const drizzle = { use: "bread_drizzle", positions: [0] };
      const bruschetta = (options: Parameters<typeof start>[0] = {}) =>
        start({ rules: [breadRule], fat: oil, others: [loaf, garlic], ...options });

      it("regnes som 8 g per 100 g brød, merket som anslag", async () => {
        const { propose, approve, check, recorded } = await bruschetta();
        const wrong = await propose(38, drizzle);
        expect(wrong).toMatchObject({ ok: false, code: "not_derived_quantity" });
        expect(JSON.stringify(wrong)).toContain("20 g (250 g brød × 8 g olje per 100 g)");
        expect(await propose(20, drizzle)).toMatchObject({ ok: true });
        expect(check().payload).toMatchObject({
          grantingRule: { id: breadRule.id },
          derivedQuantity: {
            use: "bread_drizzle",
            grams: 20,
            breadGrams: 250,
            usedOn: [{ position: 0, name: "Loff", grams: 250 }],
            notCounted: ["Hvitløk"],
          },
        });
        expect(await approve()).toMatchObject({ ok: true, data: { verdict: "approve" } });
        expect(recorded[0]?.structuredPayload).toEqual({
          displayQuantity: 20,
          displayUnit: "g",
          note: "anslått mengde; til ringling",
        });
      });

      it("gjelder bare brød med kjent vekt, og bare når kilden ikke oppgir mengden", async () => {
        const pasta = line(0, "Pasta", { displayQuantity: 250, displayUnit: "g" });
        expect(await (await bruschetta({ others: [pasta] })).propose(20, drizzle)).toMatchObject(
          noBasis,
        );
        const unknown = { ...loaf, canonicalGrams: undefined };
        expect(await (await bruschetta({ others: [unknown] })).propose(20, drizzle)).toMatchObject(
          noBasis,
        );
        const stated = { ...oil, sourceLines: ["2 tbsp olive oil"] };
        expect(await (await bruschetta({ fat: stated })).propose(20, drizzle)).toMatchObject({
          code: "source_states_quantity",
        });
      });

      it("de to reglene gir ikke lov til hverandres bruk", async () => {
        // 250 g × 3 % = 7,5 g fett; / 0,82 = 9 g. Olivenoljen har her bare regelen om brød.
        const frying = { use: "pan_frying", positions: [0] };
        expect(await (await bruschetta()).propose(9, frying)).toMatchObject(noBasis);
        const onlyFrying = { ...rule, scope: breadRule.scope } as Clarification;
        expect(
          await (await bruschetta({ rules: [onlyFrying] })).propose(20, drizzle),
        ).toMatchObject(noBasis);
      });

      it("annet fett navngis, så ingen regner det dobbelt", async () => {
        const butter = line(5, "Smør", {
          ingredientId: "ing-mvt-smor",
          displayQuantity: 10,
          displayUnit: "g",
        });
        const { propose, check } = await bruschetta({
          rules: [breadRule, rule],
          others: [loaf, butter],
        });
        expect(JSON.stringify(await propose(38, drizzle))).toContain("«Smør»");
        expect(await propose(20, drizzle)).toMatchObject({ ok: true });
        expect(check().payload).toMatchObject({ derivedQuantity: { otherFats: ["Smør"] } });
      });
    });

    describe("olje som dryppes over en ferdig rett (pkt. 17)", () => {
      const dishRule = {
        ...rule,
        id: "92d106c8-e194-472d-aa9a-59b30c4c006f",
        options: [{ label: "5 g", consequence: "Anslag.", grants: ["dish_oil_estimate"] }],
        scope: { ingredients: ["ing-mvt-olivenolje"], taskKinds: ["resolve_recipe_issue"] },
      } as unknown as Clarification;
      const oil = {
        ingredientId: "ing-mvt-olivenolje",
        name: "Olivenolje",
        note: "til dryssing",
        sourceLines: ["Olive oil"],
      };
      const tomato = line(0, "Tomat", { displayQuantity: 1, displayUnit: "stk" });
      const drizzle = { use: "dish_drizzle" };
      const caprese = (options: Parameters<typeof start>[0] = {}) =>
        start({
          rules: [dishRule],
          fat: oil,
          others: [tomato],
          recipe: { servings: 2 },
          ...options,
        });

      it("er 5 g per porsjon, merket som anslag, og følger antallet porsjoner", async () => {
        const { propose, approve, check, recorded } = await caprese();
        const wrong = await propose(5, drizzle);
        expect(wrong).toMatchObject({ ok: false, code: "not_derived_quantity" });
        expect(JSON.stringify(wrong)).toContain("10 g (2 porsjoner × 5 g olje)");
        expect(await propose(10, drizzle)).toMatchObject({ ok: true });
        expect(check().payload).toMatchObject({
          grantingRule: { id: dishRule.id },
          derivedQuantity: { use: "dish_drizzle", grams: 10, gramPerServing: 5, servings: 2 },
        });
        expect(await approve()).toMatchObject({ ok: true, data: { verdict: "approve" } });
        expect(recorded[0]?.structuredPayload).toEqual({
          displayQuantity: 10,
          displayUnit: "g",
          note: "anslått mengde; til dryssing",
          gramPerServing: 5,
        });
      });

      it("venter når antallet porsjoner ikke er avgjort, og viker for kildens egen mengde", async () => {
        const unknown = await caprese({ recipe: { servings: 2, servingsNotInSource: true } });
        expect(await unknown.propose(10, drizzle)).toMatchObject({ code: "reference_unsettled" });
        const stated = await caprese({ fat: { ...oil, sourceLines: ["2 tbsp olive oil"] } });
        expect(await stated.propose(10, drizzle)).toMatchObject({ code: "source_states_quantity" });
      });

      it("gir ikke lov til steking eller olje over brød, og de reglene gir ikke lov til dette", async () => {
        for (const use of ["pan_frying", "bread_drizzle"]) {
          expect(await (await caprese()).propose(10, { use, positions: [0] })).toMatchObject(
            noBasis,
          );
        }
        const onlyFrying = { ...rule, scope: dishRule.scope } as Clarification;
        expect(await (await caprese({ rules: [onlyFrying] })).propose(10, drizzle)).toMatchObject(
          noBasis,
        );
      });

      it("kan ikke godtas uten mengde, selv om en eldre regel tillater olje «til dryssing»", async () => {
        const older = {
          ...rule,
          id: "6b54d4c1-9767-4359-b4e1-ace0a89ec0de",
          options: [{ label: "Uten", consequence: "Tillatt.", grants: ["accept_unspecified"] }],
          scope: dishRule.scope,
        } as unknown as Clarification;
        const accept = { action: "accept_unspecified" };
        const both = await caprese({ rules: [older, dishRule] });
        const refused = await both.resolve(accept);
        expect(refused).toMatchObject({ ok: false, code: "no_rule" });
        expect(JSON.stringify(refused)).toContain("dish_drizzle");
        // Olje «etter smak» dryppes ikke over, og følger fortsatt den eldre regelen.
        const toTaste = await caprese({
          rules: [older, dishRule],
          fat: { ...oil, note: "etter smak" },
        });
        expect(await toTaste.resolve(accept)).toMatchObject({ ok: true });
        // Uten regelen om en fast mengde er det som før.
        expect(await (await caprese({ rules: [older] })).resolve(accept)).toMatchObject({
          ok: true,
        });
      });
    });

    describe("olje på mat som stekes i ovnen (pkt. 18, #900)", () => {
      const ovenRule = {
        ...rule,
        id: "0f0e0900-0000-4000-8000-000000000000",
        options: [{ label: "Ja", consequence: "Anslag.", grants: ["oven_fat_estimate"] }],
        scope: { ingredients: ["ing-mvt-olivenolje"], taskKinds: ["resolve_recipe_issue"] },
      } as unknown as Clarification;
      const oil = {
        ingredientId: "ing-mvt-olivenolje",
        name: "Olivenolje",
        note: "til dryssing",
        sourceLines: ["Olive oil"],
      };
      const grams = (displayQuantity: number, coating?: Line["coating"]): Partial<Line> => ({
        displayQuantity,
        displayUnit: "g",
        ...(coating ? { coating } : {}),
      });
      // Laksen i #900: 237 ml mel × 0,55 = 130,35 g, 15 ml salt × 1,3 = 19,5 g, 15 ml pepper × 0,6 = 9 g og
      // 237 ml panko × 0,25 = 59,25 g. Per 100 g fisk fester 4,5 g mel seg, og 18 g strø når det ligger over mel.
      const salmon = line(0, "Laks", { ...grams(672, "coated"), ingredientId: "ing-mvt-laks" });
      const flour = line(1, "Hvetemel", grams(130.35, "flour"));
      const salt = line(2, "Salt", grams(19.5, "flour_mix"));
      const pepper = line(5, "Pepper", grams(9, "flour_mix"));
      const crumb = line(3, "Panko", grams(59.25, "crumb"));
      const lemon = line(4, "Sitronsaft", { unspecifiedQuantity: true, unspecifiedAccepted: true });
      const FISH = [salmon, flour, salt, crumb, lemon, pepper];
      const ALL = [0, 1, 2, 3, 4, 5];
      const baked = (positions: number[]) => ({ use: "oven_baking", positions });
      const oven = async (options: Parameters<typeof start>[0] = {}) =>
        start({
          rules: [ovenRule],
          fat: oil,
          others: FISH,
          fatPer100Gram: 99,
          ingredients: [
            { id: "ing-mvt-laks", slug: "laks", canonicalName: "Laks", category: "fisk_skalldyr" },
          ],
          ...options,
        });

      it("regnes av maten og paneringen som fester seg, som anslag", async () => {
        const { propose, approve, check, recorded } = await oven();
        // Melet: 672 × 4,5 % = 30,24 g, altså 23,2 % av det oppgitte. Salt og pepper følger: 4,52 g og 2,09 g.
        // Strøet: 672 × 18 % = 121 g, mer enn oppgitt, så alt teller. 672 + 30 + 5 + 59 + 2 = 768 g.
        // 768 g × 3 % = 23,04 g fett; / 0,99 = 23,3 g olje. Uten fradrag: 890 g gir 27 g.
        const wrong = await propose(27, baked(ALL));
        expect(wrong).toMatchObject({ ok: false, code: "not_derived_quantity" });
        expect(JSON.stringify(wrong)).toContain("23 g");
        expect(await propose(23, baked(ALL))).toMatchObject({ ok: true });
        expect(check().payload).toMatchObject({
          grantingRule: { id: ovenRule.id },
          derivedQuantity: {
            use: "oven_baking",
            grams: 23,
            friedGrams: 768,
            usedOn: [672, 30, 5, 59, 2].map((weight) => ({ grams: weight })),
            notCounted: ["Sitronsaft"],
            dependsOnPositions: [0, 1, 2, 3, 5],
          },
        });
        expect(await approve()).toMatchObject({ ok: true, data: { verdict: "approve" } });
        expect(recorded[0]?.structuredPayload).toMatchObject({
          displayQuantity: 23,
          note: "anslått mengde; til dryssing",
        });
      });

      it("olje blandet i strøet er en del av paneringen, ikke stekefett regnet dobbelt (#919)", async () => {
        // 200 g fisk × 23 % = 46 g av 130 g strø. Oljen følger: 27 × 46 ÷ 130 = 9,6 g. 200 + 46 + 10 = 256 g.
        // 256 g × 3 % = 7,68 g fett; / 0,99 = 7,8 g olje.
        const hake = { ...salmon, displayQuantity: 200 };
        const crumbs = line(1, "Brødsmuler", grams(130, "crumb"));
        const mixed = (coating?: Line["coating"]) =>
          line(2, "Olivenolje", {
            ...grams(27, coating),
            ingredientId: oil.ingredientId,
            note: "i strøet som stekes i ovnen",
          });
        const { propose, check } = await oven({ others: [hake, crumbs, mixed("crumb_mix")] });
        const forgotten = await propose(8, baked([0, 1]));
        expect(forgotten).toMatchObject({ ok: false, code: "invalid" });
        expect(await propose(8, baked([0, 1, 2]))).toMatchObject({ ok: true });
        expect(check().payload).toMatchObject({
          derivedQuantity: {
            friedGrams: 256,
            usedOn: [200, 46, 10].map((weight) => ({ grams: weight })),
            otherFats: [],
          },
        });
        // Uten merkingen er den annet stekefett på samme mat, som før.
        const unmarked = await oven({ others: [hake, crumbs, mixed()] });
        expect(await unmarked.propose(8, baked([0, 1]))).toMatchObject(noBasis);
        // Er det oljen i strøet som mangler mengde, gjelder ikke regelen for stekefett.
        const vague = await oven({
          others: [hake, crumbs],
          fat: { ...oil, coating: "crumb_mix" },
        });
        const refused = await vague.propose(7, baked([0, 1]));
        expect(refused).toMatchObject(noBasis);
        expect(JSON.stringify(refused)).toContain("blandet i paneringen");
      });

      it("uten egen tillatelse avvises den med no_rule, og stekepannen låner den ikke", async () => {
        const onlyPan = { ...rule, scope: ovenRule.scope } as Clarification;
        for (const rules of [[], [onlyPan]]) {
          expect(await (await oven({ rules })).propose(23, baked([0, 1, 2, 3, 5]))).toMatchObject({
            ok: false,
            code: "no_rule",
          });
        }
        expect(
          await (await oven()).propose(23, { use: "pan_frying", positions: [0, 1, 2, 3, 5] }),
        ).toMatchObject(noBasis);
      });

      it("krever at paneringen er med, og at det er avgjort hva som er panering", async () => {
        const forgotten = await (await oven()).propose(20, baked([0]));
        expect(forgotten).toMatchObject({ ok: false, code: "invalid" });
        expect(JSON.stringify(forgotten)).toContain("«Panko» (3)");
        const undecided = await oven({
          others: FISH.map(({ coating: _role, ...item }) => item),
        });
        undecided.setLineIssues([
          {
            issueId: "issue-panering",
            linePosition: 1,
            kind: "uncertain_coating",
            decidedAction: null,
          },
        ]);
        expect(await undecided.propose(31, baked([0]))).toMatchObject({
          code: "reference_unsettled",
        });
      });

      it("ukjent andel som fester seg, gir ukjent mengde", async () => {
        const unknownFood = await oven({ ingredients: [] });
        expect(await unknownFood.propose(23, baked([0, 1, 2, 3, 5]))).toMatchObject(noBasis);
        const unknownFlour = line(1, "Ukjent", { ...grams(1, "flour"), displayUnit: "stk" });
        const { propose } = await oven({ others: [salmon, unknownFlour, crumb] });
        expect(await propose(23, baked([0, 1, 3]))).toMatchObject(noBasis);
      });

      it("en linje uten mengde må være godkjent slik for å holdes utenfor", async () => {
        const open = { ...lemon, unspecifiedAccepted: undefined };
        const others = [salmon, flour, salt, crumb, open, pepper];
        const all = baked(ALL);
        const { propose, setLineIssues } = await oven({ others });
        expect(await propose(23, all)).toMatchObject(noBasis);
        setLineIssues([
          {
            issueId: "issue-sitron",
            linePosition: 4,
            kind: "ill_defined_quantity",
            decidedAction: "accept_unspecified",
          },
        ]);
        expect(await propose(23, all)).toMatchObject({ ok: true });
      });
    });

    it("uten regel eller uten at agenten sier hva fettet brukes til, settes ingen mengde", async () => {
      expect(await (await start({ rules: [] })).propose(9, TOASTED)).toMatchObject(noBasis);
      const other = { ...rule, chosenOption: 1 };
      expect(await (await start({ rules: [other] })).propose(9, TOASTED)).toMatchObject(noBasis);
      const hint = await (await start()).propose(9);
      expect(hint).toMatchObject(noBasis);
      expect(JSON.stringify(hint)).toContain("cookingFat");
    });

    it("gjelder ikke frityr", async () => {
      for (const fat of [{ note: "til frityrsteking" }, { sourceLines: ["Oil for deep frying"] }]) {
        expect(await (await start({ fat })).propose(9, TOASTED)).toMatchObject(noBasis);
      }
    });

    it("kildens egen mengde går foran", async () => {
      const { propose } = await start({ fat: { sourceLines: ["2 tbsp butter"] } });
      expect(await propose(9, TOASTED)).toMatchObject({ code: "source_states_quantity" });
    });

    it("mangler vekt eller fettinnhold, eller brukes to slags stekefett, gir koden ingen mengde", async () => {
      const unknown = line(5, "Ukjent", { displayQuantity: 1, displayUnit: "stk" });
      const salt = line(6, "Salt", { unspecifiedQuantity: true });
      const more = await start({ others: [EGG, unknown, salt] });
      expect(await more.propose(9, { use: "pan_frying", positions: [0, 5] })).toMatchObject(
        noBasis,
      );
      expect(await more.propose(9, { use: "pan_frying", positions: [0, 6] })).toMatchObject(
        noBasis,
      );
      expect(await (await start({ fatPer100Gram: null })).propose(9, TOASTED)).toMatchObject(
        noBasis,
      );
      const oil = line(7, "Rapsolje", { ingredientId: "ing-mvt-rapsolje", note: "til steking" });
      const two = await start({ others: [EGG, MILK, TOAST, oil] });
      expect(await two.propose(9, TOASTED)).toMatchObject(noBasis);
    });

    it("annet fett uten nevnt bruk navngis, så agenten og kontrolløren leser stegene", async () => {
      const oil = line(7, "Rapsolje", {
        ingredientId: "ing-mvt-rapsolje",
        displayQuantity: 1,
        displayUnit: "ss",
        sourceLines: ["1 ss rapsolje"],
      });
      const { propose, check } = await start({ others: [EGG, MILK, TOAST, oil] });
      const wrong = JSON.stringify(await propose(15, TOASTED));
      expect(wrong).toContain("«Rapsolje»");
      expect(wrong).toContain("samme panne");
      // Oljen kan høre til en dressing, så den stopper ikke smøret av seg selv.
      expect(await propose(9, TOASTED)).toMatchObject({ ok: true });
      expect(check().payload).toMatchObject({ derivedQuantity: { otherFats: ["Rapsolje"] } });
    });

    it("linjene må finnes, ikke være valgfrie og ikke være fettet selv", async () => {
      const { propose } = await start();
      for (const position of [4, 8, 99]) {
        expect(
          await propose(9, { use: "pan_frying", positions: [0, 1, 2, position] }),
        ).toMatchObject({ ok: false, code: "invalid" });
      }
    });

    it("venter når maten kan bli endret, men ikke når et valg bare bekrefter ingrediensen", async () => {
      const { propose, approve, recorded, setLineIssues } = await start();
      const match = {
        issueId: "issue-loff",
        linePosition: 2,
        kind: "uncertain_ingredient_match" as const,
        decidedAction: "choose_match" as const,
      };
      setLineIssues([match]);
      expect(await propose(9, TOASTED)).toMatchObject({ code: "reference_unsettled" });
      setLineIssues([{ ...match, confirmsLine: true }]);
      expect(await propose(9, TOASTED)).toMatchObject({ ok: true });
      // Endres brødet før kontrollen, er forslaget utdatert.
      setLineIssues([match]);
      expect(await approve()).toMatchObject({ ok: true, data: { verdict: "stale" } });
      expect(recorded).toEqual([]);
    });
  });

  it("av et intervall i oppskriften kan bare høyeste verdi settes (#616)", async () => {
    const propose = async (
      displayQuantity: number,
      lineOverride: Parameters<typeof setup>[0],
      otherLines: Parameters<typeof setup>[1] = [],
    ) => {
      const { ports, claim, resolveOne } = setup(lineOverride, otherLines);
      await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
      const task = resolveOne("issue-q-line8");
      claim(task.id);
      return dispatch(ports, KEY_FOR.kunnskap, {
        action: "resolve_recipe_issue",
        input: {
          taskId: task.id,
          claimToken: TOKEN,
          resolution: { action: "set_quantity", displayQuantity, displayUnit: "ss" },
          rationale: "Mengden er lest fra linjen.",
        },
      });
    };
    const rejected = { ok: false, code: "quantity_not_in_source" };
    for (const range of [{ note: "1–2 ss" }, { sourceLines: ["1–2 tbsp oil"] }]) {
      // Mengden linjen har fra før, teller ikke når den ikke er høyeste verdi.
      const current = { displayQuantity: 1, displayUnit: "ss", ...range };
      expect(await propose(1, current)).toMatchObject(rejected);
      expect(await propose(1.5, current)).toMatchObject(rejected);
      expect(await propose(2, current)).toMatchObject({ ok: true });
    }
    // Bygger linjen på flere kildelinjer, er mengden en sum: 2 ss + 1 ss = 3 ss.
    const sum = {
      displayQuantity: 3,
      displayUnit: "ss",
      unspecifiedQuantity: false,
      sourceLines: ["1–2 tbsp oil", "1 tbsp oil"],
    };
    expect(await propose(3, sum)).toMatchObject({ ok: true });
    expect(await propose(2, sum)).toMatchObject(rejected);
    // Smøret deler kildelinje med brødet, som alt har høyeste verdi, og beholder sin egen mengde.
    const butter = {
      displayQuantity: 1,
      displayUnit: "ss",
      unspecifiedQuantity: false,
      sourceLines: ["2–3 slices of bread, buttered"],
    };
    expect(await propose(1, butter, [BREAD])).toMatchObject({ ok: true });
    expect(await propose(1, butter)).toMatchObject(rejected);
    // Uten intervall kan en valgfri linje beholde mengden den har.
    expect(
      await propose(2, { displayQuantity: 2, displayUnit: "ss", note: "valgfritt" }),
    ).toMatchObject({ ok: true });
  });

  it("underkjent forslag går tilbake i køen, eller i avklaringskøen med block", async () => {
    const { ports, claim, resolveOne, tasks, recorded } = setup();
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
    const task = resolveOne("issue-kniv");
    claim(task.id);
    await dispatch(ports, KEY_FOR.kunnskap, {
      action: "resolve_recipe_issue",
      input: {
        taskId: task.id,
        claimToken: TOKEN,
        resolution: { action: "remove" },
        rationale: "Kniven trengs ikke i noen av stegene.",
      },
    });
    const check = [...tasks.values()].find((item) => item.kind === "quality_check")!;
    claim(check.id);
    const rejected = await dispatch(ports, KEY_FOR.kontroll, {
      action: "review_recipe_issue",
      input: {
        taskId: check.id,
        claimToken: TOKEN,
        verdict: "reject",
        reason: "Steg 2 sier «hakk», så kniven trengs.",
        block: true,
      },
    });
    expect(rejected).toMatchObject({ ok: true, data: { verdict: "reject", blocked: true } });
    expect(recorded).toEqual([]);
    const blocked = [...tasks.values()].find(
      (item) => item.kind === "resolve_recipe_issue" && item.status === "blocked",
    );
    expect(blocked?.payload).toMatchObject({
      rejected: { reason: "Steg 2 sier «hakk», så kniven trengs." },
    });
  });

  it("et utdatert forslag lagres ikke, og problemet legges tilbake i køen", async () => {
    const { ports, claim, resolveOne, tasks, recorded, changeRecipe } = setup();
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
    const task = resolveOne("issue-q-line8");
    claim(task.id);
    await dispatch(ports, KEY_FOR.kunnskap, {
      action: "resolve_recipe_issue",
      input: { taskId: task.id, claimToken: TOKEN, resolution: SET_QUANTITY, rationale: RATIONALE },
    });
    const check = [...tasks.values()].find((item) => item.kind === "quality_check")!;
    expect(check.payload.fingerprint).toBe("v1");
    changeRecipe();
    claim(check.id);
    const result = await dispatch(ports, KEY_FOR.kontroll, {
      action: "review_recipe_issue",
      input: { taskId: check.id, claimToken: TOKEN, verdict: "approve", reason: REASON },
    });
    expect(result).toMatchObject({ ok: true, data: { verdict: "stale" } });
    expect(recorded).toEqual([]);
    const again = [...tasks.values()].filter(
      (item) =>
        item.kind === "resolve_recipe_issue" &&
        item.status === "pending" &&
        item.subjectDetail === "issue-q-line8",
    );
    expect(again).toHaveLength(1);
  });

  it("en redaktør som avgjør problemet imens, vinner: ingenting lagres, ingenting legges i kø", async () => {
    const { ports, claim, resolveOne, tasks, recorded, closeByEditor } = setup();
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
    const task = resolveOne("issue-q-line8");
    claim(task.id);
    await dispatch(ports, KEY_FOR.kunnskap, {
      action: "resolve_recipe_issue",
      input: { taskId: task.id, claimToken: TOKEN, resolution: SET_QUANTITY, rationale: RATIONALE },
    });
    closeByEditor("issue-q-line8");
    const check = [...tasks.values()].find((item) => item.kind === "quality_check")!;
    claim(check.id);
    const rejected = await dispatch(ports, KEY_FOR.kontroll, {
      action: "review_recipe_issue",
      input: { taskId: check.id, claimToken: TOKEN, verdict: "reject", reason: REASON },
    });
    expect(rejected).toMatchObject({ ok: true, data: { verdict: "reject", requeued: false } });
    expect(recorded).toEqual([]);
  });
});

describe("feil ingrediens og manglende linje (#769, #787)", () => {
  type Line = RecipeIssueRecipe["ingredients"][number];
  const line = (position: number, name: string, fields: Partial<Line> = {}): Line => ({
    ...BREAD,
    position,
    ingredientId: `ing-${name.toLowerCase()}`,
    name,
    countedUnit: null,
    sourceLines: undefined,
    ...fields,
  });
  // Gazpacho: 160 g brød i garnityret, og en annen olje i suppen.
  const SOUP_OIL = line(7, "Olivenolje", {
    displayQuantity: 2,
    displayUnit: "ss",
    section: "Suppe",
  });
  const CROUTONS = line(9, "Loff", {
    displayQuantity: 160,
    displayUnit: "g",
    canonicalGrams: 160,
    section: "Garnityr",
  });
  const SERRANO = line(8, "Jalapeño", {
    displayQuantity: 6,
    displayUnit: "stk",
    section: "Suppe",
    sourceLines: ["3–6 fresh serrano chili peppers (start with 3)"],
    note: "begynn med 3",
    unspecifiedQuantity: false,
    optional: false,
  });
  const STEP = "Dice the bread, and fry it in a little olive oil until brown.";
  const rule = {
    id: "ede46865-1111-4111-8111-111111111111",
    title: "Stekefett uten mengde",
    status: "decided",
    answer: "Regn med fett fra Matvaretabellen",
    options: [{ label: "Regn", consequence: "Anslag.", grants: ["cooking_fat_estimate"] }],
    chosenOption: 0,
    scope: { ingredients: ["ing-olivenolje"], taskKinds: ["resolve_recipe_issue"] },
  } as unknown as Clarification;
  const ADD_OIL = {
    action: "add_ingredient",
    ingredientId: "ing-olivenolje",
    section: "Garnityr",
    sourceText: "fry it in a little olive oil",
    displayQuantity: 5,
    displayUnit: "g",
    note: "til steking",
    cookingFat: { use: "pan_frying", positions: [9] },
  };

  function start({
    rules = [rule],
    served = [],
  }: { rules?: Clarification[]; served?: Line[] } = {}) {
    const missing = issue("issue-fett", "missing_ingredient", "warning");
    const base = setup(
      SERRANO,
      [SOUP_OIL, CROUTONS, ...served],
      [
        issue("issue-kobling", "uncertain_ingredient_match"),
        { ...missing, subject: { ...missing.subject, linePosition: null, stepOrder: 9 } },
      ],
    );
    const ingredients = [
      "Olivenolje",
      "Rapsolje",
      "Loff",
      "Chili",
      "Jalapeño",
      "Koriander",
      "Hvitløk",
    ].map((name) => ({
      id: `ing-${name.toLowerCase()}`,
      slug: name.toLowerCase(),
      canonicalName: name,
    }));
    const ports = {
      ...base.ports,
      ingredientIdentity: {
        canonicalId: (id: string) => id,
        databaseId: (id: string) => id,
        canonicalIdForRow: (row: { id: string }) => row.id,
      } as never,
      content: { ...base.ports.content, listIngredients: async () => ingredients as never },
      recipeIssues: {
        ...base.ports.recipeIssues,
        portionMassFacts: async () => null,
        openLineIssues: async () => [],
        sourceIngredientLines: async () => [
          "2 tbsp olive oil",
          "bread",
          "Cilantro (optional)",
          "2 cloves of garlic",
          ...served.flatMap(({ sourceLines }) => sourceLines ?? []),
        ],
        sourceSteps: async () => ["Serve chilled.", STEP],
      } as RecipeIssuePort,
      gaps: {
        currentNutrition: async () => ({
          values: [{ claim: "", value: 100, unit: "g_fat", basis: "per_100g" }],
        }),
      } as unknown as GapPort,
      clarifications: {
        list: async ({ statuses }: { statuses: string[] }) =>
          rules.filter((item) => statuses.includes(item.status)),
      } as unknown as ClarificationPort,
    };
    const propose = async (resolution: Record<string, unknown>) => {
      await dispatch(ports, KEY_FOR.koordinator, {
        action: "enqueue_recipe_issue_tasks",
        input: {},
      });
      const kind = resolution.action === "choose_match" ? "issue-kobling" : "issue-fett";
      const task = [...base.tasks.values()].find(
        (item) => item.kind === "resolve_recipe_issue" && item.subjectDetail === kind,
      )!;
      base.claim(task.id);
      return dispatch(ports, KEY_FOR.kunnskap, {
        action: "resolve_recipe_issue",
        input: {
          taskId: task.id,
          claimToken: TOKEN,
          resolution,
          rationale: "Kilden sier noe annet enn linjen.",
        },
      });
    };
    const check = () => [...base.tasks.values()].find((item) => item.kind === "quality_check");
    const review = (verdict: "approve" | "reject") => {
      const task = check()!;
      base.claim(task.id);
      return dispatch(ports, KEY_FOR.kontroll, {
        action: "review_recipe_issue",
        input: { taskId: task.id, claimToken: TOKEN, verdict, reason: REASON },
      });
    };
    return { ...base, propose, check, review };
  }
  const SWAP = { action: "choose_match", matchedIngredientId: "ing-chili", variety: "serrano" };

  it("en feil kobling rettes med sorten kilden navngir, etter uavhengig kontroll", async () => {
    const { propose, review, recorded } = start();
    expect(await propose(SWAP)).toMatchObject({ ok: true, data: { action: "choose_match" } });
    expect(recorded).toEqual([]);
    expect(await review("approve")).toMatchObject({ ok: true, data: { verdict: "approve" } });
    expect(recorded[0]).toMatchObject({
      action: "choose_match",
      structuredPayload: { matchedIngredientId: "ing-chili", variety: "serrano" },
    });
  });

  it("avviser en sort kilden ikke nevner, og en ingrediens som ikke finnes", async () => {
    const { propose, check } = start();
    expect(await propose({ ...SWAP, variety: "habanero" })).toMatchObject({
      code: "variety_not_in_source",
    });
    expect(await propose({ ...SWAP, matchedIngredientId: "ing-finnes-ikke" })).toMatchObject({
      code: "unknown_ingredient",
    });
    expect(check()).toBeUndefined();
  });

  it("koden regner ut oljen i garnityret: 160 g × 3 % = 4,8, altså 5 g", async () => {
    const { propose, check, review, recorded } = start();
    expect(await propose({ ...ADD_OIL, displayQuantity: 10 })).toMatchObject({
      code: "not_derived_quantity",
      message: expect.stringContaining("5 g"),
    });
    expect(await propose(ADD_OIL)).toMatchObject({ ok: true });
    expect(check()!.payload).toMatchObject({
      sourcePassage: STEP,
      grantingRule: { id: rule.id },
      derivedQuantity: { grams: 5, friedGrams: 160, otherFats: ["Olivenolje"] },
    });
    expect(await review("approve")).toMatchObject({ ok: true });
    expect(recorded[0]?.structuredPayload).toEqual({
      ingredientId: "ing-olivenolje",
      section: "Garnityr",
      sourceText: "fry it in a little olive oil",
      displayQuantity: 5,
      displayUnit: "g",
      note: "anslått mengde; til steking",
    });
  });

  it("sier kilden bare at maten stekes, regnes fettet ut: 350 g kokebanan × 3 % = 10,5, altså 11 g (#1143)", async () => {
    const plantain = line(14, "Kokebanan", {
      displayQuantity: 350,
      displayUnit: "g",
      canonicalGrams: 350,
      section: "Garnityr",
      sourceLines: ["sautéed sliced ripe plantains"],
    });
    const scope = { ...rule.scope, ingredients: ["ing-rapsolje", "ing-olivenolje"] };
    const { propose, check } = start({ rules: [{ ...rule, scope }], served: [plantain] });
    expect(
      await propose({
        ...ADD_OIL,
        ingredientId: "ing-rapsolje",
        sourceText: "sautéed sliced ripe plantains",
        displayQuantity: 11,
        cookingFat: { use: "pan_frying", positions: [14] },
      }),
    ).toMatchObject({ ok: true });
    expect(check()!.payload).toMatchObject({
      derivedQuantity: { grams: 11, friedGrams: 350, otherFats: ["Olivenolje"] },
      resolution: { structuredPayload: { note: "anslått mengde; til steking" } },
    });
  });

  it("uten regel, kildetekst, kjent ingrediens eller riktig del legges ingenting til", async () => {
    expect(await start({ rules: [] }).propose(ADD_OIL)).toMatchObject({
      code: "quantity_not_in_source",
    });
    const { propose, check } = start();
    const refused: Array<[Record<string, unknown>, string]> = [
      [{ sourceText: "a knob of butter" }, "not_in_source"],
      [{ ingredientId: "ing-finnes-ikke" }, "unknown_ingredient"],
      [{ section: "Saus" }, "unknown_section"],
      [{ section: "Suppe" }, "already_listed"],
      // Koriander står som valgfri uten mengde i kilden: ingen mengde å lese, ingen regel som regner den ut.
      [
        { ingredientId: "ing-koriander", sourceText: "Cilantro (optional)", cookingFat: undefined },
        "quantity_not_in_source",
      ],
    ];
    for (const [change, code] of refused) {
      expect(await propose({ ...ADD_OIL, ...change })).toMatchObject({ ok: false, code });
    }
    expect(check()).toBeUndefined();
  });

  it("to fedd hvitløk blir ikke to hele hvitløk", async () => {
    const { propose, check } = start();
    const garlic = {
      action: "add_ingredient",
      ingredientId: "ing-hvitløk",
      section: "Suppe",
      sourceText: "2 cloves of garlic",
      displayQuantity: 2,
      displayUnit: "stk",
    };
    expect(await propose(garlic)).toMatchObject({
      code: "counted_unit_mismatch",
      message: expect.stringContaining("«fedd»"),
    });
    expect(await propose({ ...garlic, countedUnit: "fedd" })).toMatchObject({ ok: true });
    expect(check()!.payload).toMatchObject({
      resolution: { structuredPayload: { displayQuantity: 2, countedUnit: "fedd" } },
    });
  });

  it("en manglende linje kan legges til, men en linje kan ikke legges til fra andre problemer", () => {
    expect(agentActionsForIssue(issue("issue-fett", "missing_ingredient", "warning"))).toEqual([
      "add_ingredient",
      "edit_steps",
      "dismiss",
      "requeue",
    ]);
    expect(agentActionsForIssue(QUANTITY)).not.toContain("add_ingredient");
  });
});

describe("ris som kan være målt før eller etter koking (#932)", () => {
  const RICE = issue("issue-ris", "uncertain_cooked_amount");
  it("agenten svarer med measuredAs og linjens mengde uendret", async () => {
    const line = {
      ingredientId: "ing-ris",
      name: "Ris",
      displayQuantity: 474,
      displayUnit: "ml",
      optional: false,
      unspecifiedQuantity: false,
      sourceLines: ["2 cups day-old rice"],
    };
    const context = setup(line, [], [RICE]);
    await dispatch(context.ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
    const task = context.resolveOne(RICE.issueId);
    context.claim(task.id);
    const propose = (fields: object) =>
      dispatch(context.ports, KEY_FOR.kunnskap, {
        action: "resolve_recipe_issue",
        input: {
          taskId: task.id,
          claimToken: TOKEN,
          resolution: { action: "set_quantity", displayUnit: "ml", ...fields },
          rationale: "Dagen gammel ris til stekt ris er kokt på forhånd.",
        },
      });
    const required = { ok: false, code: "measured_form_required" };
    expect(await propose({ displayQuantity: 474 })).toMatchObject(required);
    expect(await propose({ displayQuantity: 500, measuredAs: "cooked" })).toMatchObject(required);
    expect(await propose({ displayQuantity: 474, measuredAs: "cooked" })).toMatchObject({
      ok: true,
    });
    const check = [...context.tasks.values()].find(({ kind }) => kind === "quality_check");
    expect(check!.payload).toMatchObject({
      resolution: { structuredPayload: { displayQuantity: 474, measuredAs: "cooked" } },
    });
  });
});

describe("vekt oppgitt med bein (#868)", () => {
  const BONE = issue("issue-bein", "uncertain_edible_weight");
  const CHICKEN = {
    ingredientId: "ing-kylling",
    name: "Kylling",
    displayQuantity: 1350,
    displayUnit: "g",
    canonicalGrams: 1350,
    note: "uten skinn",
    optional: false,
    unspecifiedQuantity: false,
    sourceLines: ["3 lbs (1350 g), chicken parts with skin removed"],
  };
  const start = (line: object = {}) => {
    const context = setup({ ...CHICKEN, ...line }, [], [BONE]);
    const propose = async (fields: object) => {
      await dispatch(context.ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
      const task = context.resolveOne(BONE.issueId);
      context.claim(task.id);
      return dispatch(context.ports, KEY_FOR.kunnskap, {
        action: "resolve_recipe_issue",
        input: {
          taskId: task.id,
          claimToken: TOKEN,
          resolution: { action: "set_edible_weight", ...fields },
          rationale: "Kilden sier «chicken parts», som selges med bein.",
        },
      });
    };
    const check = () => [...context.tasks.values()].find((task) => task.kind === "quality_check");
    return { ...context, propose, check };
  };

  it("koden slår opp andelen, og kontrolløren ser grammene før og etter", async () => {
    const { propose, check, recorded } = start();
    expect(agentActionsForIssue(BONE)).toEqual(["set_edible_weight"]);
    expect(await propose({ lookupKey: "mvt:03.332" })).toMatchObject({ ok: true });
    expect(check()!.payload).toMatchObject({
      resolution: { structuredPayload: { fraction: 0.74, foodId: "03.332" } },
      // 1350 × 0,74 = 999
      edibleWeight: { statedGrams: 1350, edibleGrams: 999, ediblePercent: 74 },
    });
    expect(recorded).toEqual([]);
  });

  it("vekten kan også være uten bein, så alt spises", async () => {
    const { propose, check } = start();
    expect(await propose({ allEdible: true })).toMatchObject({ ok: true });
    expect(check()!.payload).toMatchObject({
      resolution: { structuredPayload: { fraction: 1 } },
      edibleWeight: { edibleGrams: 1350 },
    });
  });

  it("andelen må komme fra Matvaretabellen, og agenten kan ikke oppgi et tall", async () => {
    const { propose, check } = start();
    const refused: Array<[object, string]> = [
      [{}, "invalid_input"],
      [{ lookupKey: "mvt:03.332", allEdible: true }, "invalid_input"],
      [{ lookupKey: "03.332" }, "invalid_lookup"],
      [{ lookupKey: "mvt:99.999" }, "invalid_lookup"],
      [{ lookupKey: "mvt:03.332", fraction: 0.9 }, "invalid_input"],
    ];
    for (const [fields, code] of refused) {
      expect(await propose(fields)).toMatchObject({ ok: false, code });
    }
    expect(check()).toBeUndefined();
    const withoutWeight = start({ canonicalGrams: undefined });
    expect(await withoutWeight.propose({ allEdible: true })).toMatchObject({ code: "no_weight" });
  });
});

describe("vann som kan være kokevann (#1121)", () => {
  const BOILED = issue("issue-vann", "uncertain_edible_weight");
  const WATER = {
    ingredientId: "ing-mvt-vann",
    name: "Vann",
    displayQuantity: 948,
    displayUnit: "ml",
    note: null,
    optional: false,
    unspecifiedQuantity: false,
    sourceLines: ["4 cups water"],
    cookingWater: "unclear" as const,
  };
  const start = (line: object = WATER) => {
    const context = setup(line as typeof WATER, [], [BOILED]);
    const propose = async (fields: object) => {
      await dispatch(context.ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
      const task = context.resolveOne(BOILED.issueId);
      context.claim(task.id);
      return dispatch(context.ports, KEY_FOR.kunnskap, {
        action: "resolve_recipe_issue",
        input: {
          taskId: task.id,
          claimToken: TOKEN,
          resolution: { action: "set_edible_weight", ...fields },
          rationale: "Kilden sier at linsene skal renne av seg etter kokingen.",
        },
      });
    };
    const check = () => [...context.tasks.values()].find((task) => task.kind === "quality_check");
    return { propose, check };
  };

  it.each([
    [{ pouredOff: true }, "poured_off"],
    [{ allEdible: true }, "stays"],
  ])("%o gir %s, og kontrolløren ser svaret", async (fields, cookingWater) => {
    const { propose, check } = start();
    expect(await propose(fields)).toMatchObject({ ok: true });
    expect(check()!.payload).toMatchObject({
      resolution: { structuredPayload: { cookingWater } },
      edibleWeight: { cookingWater },
    });
  });

  it("krever ett svar, og gjelder bare vann", async () => {
    const { propose, check } = start();
    for (const fields of [{}, { pouredOff: true, allEdible: true }, { lookupKey: "mvt:03.332" }])
      expect(await propose(fields)).toMatchObject({ ok: false, code: "invalid_input" });
    expect(check()).toBeUndefined();
    const other = start({ ...WATER, cookingWater: undefined, canonicalGrams: 900 });
    expect(await other.propose({ pouredOff: true })).toMatchObject({ code: "invalid_input" });
  });
});

describe("hermetikk oppgitt med væsken i boksen (#910)", () => {
  const CAN = issue("issue-boks", "uncertain_edible_weight");
  const BEANS = {
    ingredientId: "ing-mvt-svarte-bonner",
    name: "Svarte bønner",
    displayQuantity: 420,
    displayUnit: "g",
    canonicalGrams: 420,
    note: "1 boks, uten væsken",
    optional: false,
    unspecifiedQuantity: false,
    sourceLines: ["1 can (15 oz) black beans, drained"],
  };
  const EAN = "7035620045745";
  const start = (share: DrainedShareLookup | null, line: object = BEANS) => {
    const context = setup({ ...BEANS, ...line }, [], [CAN]);
    context.ports.recipeIssues!.drainedShare = async () => share;
    const propose = async (fields: object) => {
      await dispatch(context.ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
      const task = context.resolveOne(CAN.issueId);
      context.claim(task.id);
      return dispatch(context.ports, KEY_FOR.kunnskap, {
        action: "resolve_recipe_issue",
        input: {
          taskId: task.id,
          claimToken: TOKEN,
          resolution: { action: "set_edible_weight", ...fields },
          rationale: "Kilden oppgir vekten på boksen, og væsken helles av.",
        },
      });
    };
    const check = () => [...context.tasks.values()].find((task) => task.kind === "quality_check");
    return { propose, check };
  };
  const KNOWN: DrainedShareLookup = {
    ok: true,
    fraction: 0.61,
    basis: "producer",
    product: { name: "Bønner Sorte 380g", ean: EAN },
  };

  it("koden leser andelen av butikkvaren, og kontrolløren ser varen og grammene", async () => {
    const { propose, check } = start(KNOWN);
    expect(await propose({ lookupKey: EAN })).toMatchObject({ ok: true });
    expect(check()!.payload).toMatchObject({
      resolution: { structuredPayload: { fraction: 0.61, productEan: EAN } },
      // 420 × 0,61 = 256,2
      edibleWeight: {
        statedGrams: 420,
        edibleGrams: 256,
        ediblePercent: 61,
        source: expect.stringContaining("Bønner Sorte 380g"),
      },
    });
  });

  it("krever strekkoden også når bare fremgangsmåten sier at væsken helles av (#1078)", async () => {
    const line = { sourceLines: ["1 can (15 oz) black beans"], weightWithLiquid: true };
    const { propose, check } = start(KNOWN, line);
    expect(await propose({ lookupKey: "mvt:06.001" })).toMatchObject({ code: "invalid_lookup" });
    expect(await propose({ lookupKey: EAN })).toMatchObject({ ok: true });
    expect(check()!.payload).toMatchObject({ edibleWeight: { edibleGrams: 256 } });
  });

  it("vekten på boksen kan alt være uten væske", async () => {
    const { propose, check } = start(null);
    expect(await propose({ allEdible: true })).toMatchObject({ ok: true });
    expect(check()!.payload).toMatchObject({ edibleWeight: { edibleGrams: 420 } });
  });

  it("uten kjent andel godtas ingenting", async () => {
    const unknown = start({ ok: false, message: "Andelen uten væske er ukjent." });
    expect(await unknown.propose({ lookupKey: EAN })).toMatchObject({ code: "invalid_lookup" });
    expect(await unknown.propose({ lookupKey: "mvt:06.001" })).toMatchObject({
      code: "invalid_lookup",
      message: expect.stringContaining("strekkoden"),
    });
    expect(unknown.check()).toBeUndefined();
    expect(await start(null).propose({ lookupKey: EAN })).toMatchObject({ code: "unavailable" });
  });
});

describe("panering (#869)", () => {
  const COATING = {
    ...issue("issue-panering", "uncertain_coating"),
    subject: { linePosition: 1, ingredientName: "Hvetemel", stepOrder: null, equipmentName: null },
  };
  const lineAt = (position: number, ingredientId: string, name: string, extra: object = {}) => ({
    position,
    ingredientId,
    name,
    displayQuantity: 100,
    displayUnit: "g",
    countedUnit: null,
    canonicalGrams: 100,
    note: null,
    optional: false,
    unspecifiedQuantity: false,
    section: null,
    ...extra,
  });
  const INGREDIENTS = [
    { id: "ing-laks", slug: "laks", canonicalName: "Laks", category: "fisk_skalldyr" },
    { id: "ing-svin", slug: "svin", canonicalName: "Svinekjøtt", category: "kjøtt" },
  ];
  const rule = {
    id: "de91d7cf-0b93-4d6b-8b90-d6e2e870ae69",
    status: "decided",
    title: "Panering av fisk",
    answer: "Bare det som fester seg.",
    options: [
      { label: "Bare det som fester seg", consequence: "Regnes.", grants: ["coating_adherence"] },
      { label: "Alt", consequence: "Alt teller." },
    ],
    chosenOption: 0,
    scope: { categories: ["fisk_skalldyr"], taskKinds: ["resolve_recipe_issue"] },
  } as unknown as Clarification;
  const ROLES = { coated: [8], flour: [1], mixedInFlour: [2], crumbs: [3] };
  const start = (
    rules: Clarification[] = [rule],
    food: object = { ingredientId: "ing-laks", name: "Laks" },
    flour: object = {},
  ) => {
    const context = setup(
      { ...lineAt(8, "ing-laks", "Laks"), ...food } as never,
      [
        lineAt(1, "ing-mel", "Hvetemel", flour),
        lineAt(2, "ing-salt", "Salt"),
        lineAt(3, "ing-panko", "Panko"),
      ] as never,
      [COATING],
    );
    const ports = {
      ...context.ports,
      content: { ...context.ports.content, listIngredients: async () => INGREDIENTS as never },
      clarifications: {
        list: async ({ statuses }: { statuses: string[] }) =>
          rules.filter((item) => statuses.includes(item.status)),
      } as unknown as ClarificationPort,
    };
    const propose = async (fields: object) => {
      await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
      const task = context.resolveOne(COATING.issueId);
      context.claim(task.id);
      return dispatch(ports, KEY_FOR.kunnskap, {
        action: "resolve_recipe_issue",
        input: {
          taskId: task.id,
          claimToken: TOKEN,
          resolution: { action: "set_coating", ...fields },
          rationale: "Laksen vendes i melblandingen og til slutt i pankoen.",
        },
      });
    };
    const check = () => [...context.tasks.values()].find((task) => task.kind === "quality_check");
    return { propose, check };
  };

  it("agenten oppgir bare linjene, og kontrolløren ser andelene og regelen", async () => {
    expect(agentActionsForIssue(COATING)).toEqual(["set_coating"]);
    const { propose, check } = start();
    expect(await propose(ROLES)).toMatchObject({ ok: true });
    expect(check()!.payload).toMatchObject({
      resolution: {
        structuredPayload: {
          assignments: [
            { position: 8, ingredientId: "ing-laks", role: "coated" },
            { position: 1, ingredientId: "ing-mel", role: "flour" },
            { position: 2, ingredientId: "ing-salt", role: "flour_mix" },
            { position: 3, ingredientId: "ing-panko", role: "crumb" },
          ],
        },
      },
      grantingRule: { id: rule.id },
      coating: { gramsPer100gFish: { flour: 4.5, crumbs: 18 } },
    });
  });

  it("olje og salt blandet i strøet får egen rolle, også uten mengde (#919)", async () => {
    const { propose, check } = start();
    expect(await propose({ coated: [8], crumbs: [3], mixedInCrumbs: [2] })).toMatchObject({
      ok: true,
    });
    expect(check()!.payload).toMatchObject({
      resolution: {
        structuredPayload: {
          assignments: [{ role: "coated" }, { role: "crumb" }, { position: 2, role: "crumb_mix" }],
        },
      },
    });
    const refused = await start().propose({ coated: [8], flour: [1], mixedInCrumbs: [2] });
    expect(refused).toMatchObject({ ok: false, code: "invalid_input" });
  });

  it("strø uten mel har en egen andel", async () => {
    const { propose, check } = start();
    expect(await propose({ coated: [8], crumbs: [3] })).toMatchObject({ ok: true });
    expect(check()!.payload).toMatchObject({ coating: { gramsPer100gFish: { crumbs: 23 } } });
  });

  it("fisk krever en avgjort regel som gir lov, og annen mat teller i sin helhet", async () => {
    expect(await start([]).propose(ROLES)).toMatchObject({ code: "no_rule" });
    expect(await start([{ ...rule, chosenOption: 1 }]).propose(ROLES)).toMatchObject({
      code: "no_rule",
    });
    const meat = start([], { ingredientId: "ing-svin", name: "Svinekjøtt" });
    expect(await meat.propose(ROLES)).toMatchObject({ ok: true });
    expect(meat.check()!.payload).not.toHaveProperty("grantingRule");
    expect(JSON.stringify(meat.check()!.payload.coating)).toContain("Alt oppskriften oppgir");
  });

  it("avviser ufullstendige roller, tall fra agenten og linjer uten mengde", async () => {
    const { propose, check } = start();
    const refused: Array<[object, string]> = [
      [{}, "invalid_input"],
      [{ coated: [8] }, "invalid_input"],
      [{ flour: [1] }, "invalid_input"],
      [{ ...ROLES, notCoating: true }, "invalid_input"],
      [{ ...ROLES, crumbs: [1] }, "invalid_input"],
      [{ ...ROLES, crumbs: [42] }, "invalid_input"],
      [{ ...ROLES, fraction: 0.2 }, "invalid_input"],
    ];
    for (const [fields, code] of refused) {
      expect(await propose(fields)).toMatchObject({ ok: false, code });
    }
    expect(check()).toBeUndefined();
    const vague = start([rule], undefined, { unspecifiedQuantity: true });
    expect(await vague.propose(ROLES)).toMatchObject({ code: "no_weight" });
    const unknown = start([rule], { ingredientId: "ing-ukjent" });
    expect(await unknown.propose(ROLES)).toMatchObject({ code: "unknown_ingredient" });
  });

  describe("mel og strø uten mengde, som fisk vendes i (#1125)", () => {
    const startWithout = async (
      name = "Hvetemel",
      rules: Clarification[] = [rule],
      fish: object = {},
      lineIssues: object[] = [],
    ) => {
      const open = {
        ...issue("issue-mel", "ill_defined_quantity"),
        subject: { linePosition: 1, ingredientName: name, stepOrder: null, equipmentName: null },
      };
      const none = { displayQuantity: null, displayUnit: null, canonicalGrams: undefined };
      const context = setup(
        lineAt(8, "ing-laks", "Laks", {
          displayQuantity: 4,
          displayUnit: "stk",
          canonicalGrams: 672,
          ...fish,
        }) as never,
        [
          lineAt(1, "ing-mel", name, {
            ...none,
            unspecifiedQuantity: true,
            note: "til å vende laksen i",
            sourceLines: ["Flour"],
          }),
        ] as never,
        [open],
      );
      const ports = {
        ...context.ports,
        recipeIssues: {
          ...context.ports.recipeIssues,
          portionMassFacts: async () => null,
          openLineIssues: async () => lineIssues,
        },
        content: { ...context.ports.content, listIngredients: async () => INGREDIENTS as never },
        clarifications: {
          list: async ({ statuses }: { statuses: string[] }) =>
            rules.filter((item) => statuses.includes(item.status)),
        } as unknown as ClarificationPort,
      } as typeof context.ports;
      await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
      const task = context.resolveOne(open.issueId);
      context.claim(task.id);
      const propose = (displayQuantity: number, coatedFish?: object) =>
        dispatch(ports, KEY_FOR.kunnskap, {
          action: "resolve_recipe_issue",
          input: {
            taskId: task.id,
            claimToken: TOKEN,
            resolution: {
              action: "set_quantity",
              displayQuantity,
              displayUnit: "g",
              ...(coatedFish ? { coatedFish } : {}),
            },
            rationale: "Laksen vendes i melet på alle sider før den stekes.",
          },
        });
      const check = () => [...context.tasks.values()].find((item) => item.kind === "quality_check");
      return { propose, check };
    };

    it("koden regner ut melet som fester seg, og merker det som anslag", async () => {
      const { propose, check } = await startWithout();
      expect(JSON.stringify(await propose(30))).toContain("coatedFish");
      // 672 g × 4,5 g per 100 g = 30,24 g.
      const wrong = await propose(50, { positions: [8] });
      expect(wrong).toMatchObject({ ok: false, code: "not_derived_quantity" });
      expect(JSON.stringify(wrong)).toContain("30 g");
      expect(await propose(30, { positions: [8] })).toMatchObject({ ok: true });
      expect(check()!.payload).toMatchObject({
        resolution: {
          structuredPayload: {
            displayQuantity: 30,
            displayUnit: "g",
            note: "anslått mengde; til å vende laksen i",
          },
        },
        grantingRule: { id: rule.id },
        derivedQuantity: {
          method: "coating_adherence",
          grams: 30,
          coated: [{ position: 8, grams: 672 }],
          dependsOnPositions: [8],
        },
      });
      expect(JSON.stringify(check()!.payload.resolution)).not.toContain("coatedFish");
    });

    it("strø fester seg bedre enn mel, og mindre når det er mel under", async () => {
      // 672 g × 23 % = 154,56 g, og 672 g × 18 % = 120,96 g.
      const crumbs = await startWithout("Panko");
      expect(await crumbs.propose(155, { positions: [8] })).toMatchObject({ ok: true });
      const overFlour = await startWithout("Panko");
      expect(await overFlour.propose(121, { positions: [8], overFlour: true })).toMatchObject({
        ok: true,
      });
    });

    it("gjelder bare fisk, og bare når en regel gir lov og fiskens vekt er avgjort", async () => {
      const coatedFish = { positions: [8] };
      const meat = await startWithout("Hvetemel", [rule], {
        ingredientId: "ing-svin",
        name: "Svinekjøtt",
      });
      expect(await meat.propose(30, coatedFish)).toMatchObject({ code: "quantity_not_in_source" });
      const noRule = await startWithout("Hvetemel", []);
      expect(await noRule.propose(30, coatedFish)).toMatchObject({ code: "no_rule" });
      const unweighed = await startWithout("Hvetemel", [rule], { canonicalGrams: undefined });
      expect(await unweighed.propose(30, coatedFish)).toMatchObject({
        code: "quantity_not_in_source",
      });
      const undecided = await startWithout("Hvetemel", [rule], {}, [
        {
          issueId: "issue-vekt",
          linePosition: 8,
          kind: "uncertain_edible_weight",
          decidedAction: null,
        },
      ]);
      expect(await undecided.propose(30, coatedFish)).toMatchObject({
        code: "reference_unsettled",
      });
      const salt = await startWithout("Salt");
      expect(await salt.propose(30, coatedFish)).toMatchObject({ code: "invalid_input" });
      const flour = await startWithout();
      for (const wrong of [
        { positions: [1] },
        { positions: [42] },
        { ...coatedFish, overFlour: true },
      ])
        expect(await flour.propose(30, wrong)).toMatchObject({ code: "invalid_input" });
    });
  });

  it("det kan også avgjøres at oppskriften ikke har panering", async () => {
    const { propose, check } = start([]);
    expect(await propose({ notCoating: true })).toMatchObject({ ok: true });
    expect(check()!.payload).toMatchObject({
      resolution: {
        structuredPayload: {
          assignments: [{ position: 1, ingredientId: "ing-mel", role: "none" }],
        },
      },
    });
  });
});

describe("avvik fra kilden (#881)", () => {
  const WORDS = "use the cooking water and broth half and half, instead of pure broth.";
  const DEVIATION: RecipeIssueView = {
    ...issue("issue-avvik", "source_deviation"),
    context: { sourceText: WORDS },
  };
  const BROTH = {
    ingredientId: "ing-gronnsakskraft",
    name: "Grønnsakskraft",
    displayQuantity: 474,
    displayUnit: "ml",
    note: null,
    optional: false,
    unspecifiedQuantity: false,
    sourceLines: ["2 cups of vegetable broth"],
  };
  const start = (deviation = DEVIATION) => {
    const context = setup(BROTH, [], [deviation]);
    const propose = async (fields: object) => {
      await dispatch(context.ports, KEY_FOR.koordinator, { action: "enqueue_recipe_issue_tasks" });
      const task = context.resolveOne(deviation.issueId);
      context.claim(task.id);
      return dispatch(context.ports, KEY_FOR.kunnskap, {
        action: "resolve_recipe_issue",
        input: {
          taskId: task.id,
          claimToken: TOKEN,
          resolution: { action: "correct_from_source", ...fields },
          rationale: "Kilden sier at halvparten av væsken skal være kokevann.",
        },
      });
    };
    const check = () => [...context.tasks.values()].find((task) => task.kind === "quality_check");
    return { ...context, propose, check };
  };

  it("kontrolløren ser kildens ord og hvordan mengden følger av dem", async () => {
    const { propose, check, recorded } = start();
    expect(agentActionsForIssue(DEVIATION)).toEqual(["correct_from_source"]);
    // 474 ÷ 2 = 237
    const correction = {
      displayQuantity: 237,
      displayUnit: "ml",
      steps: ["Spar 2,4 dl kokevann."],
    };
    expect(await propose(correction)).toMatchObject({ ok: true });
    expect(check()!.payload).toMatchObject({
      sourcePassage: WORDS,
      sourceQuantity: { method: "source_share", words: "half and half", fromQuantity: 474 },
    });
    expect(recorded).toEqual([]);
  });

  it("et tall som ikke følger av kildens ord, avvises", async () => {
    const { propose, check } = start();
    const refused: Array<[object, string]> = [
      [{ displayQuantity: 300, displayUnit: "ml" }, "not_in_source"],
      [{ note: "og 300 ml kokevann" }, "not_in_source"],
      [{}, "not_in_source"],
      // Kildens ord er de som er registrert; agenten kan ikke legge ved sine egne.
      [{ displayQuantity: 300, displayUnit: "ml", sourceText: "300 ml broth" }, "invalid_input"],
    ];
    for (const [fields, code] of refused) {
      expect(await propose(fields)).toMatchObject({ ok: false, code });
    }
    expect(check()).toBeUndefined();
  });

  it("uten registrerte kildeord kan ingenting foreslås", async () => {
    const { propose } = start({ ...DEVIATION, context: null });
    expect(await propose({ note: "og kokevann" })).toMatchObject({ code: "not_in_source" });
  });
});
