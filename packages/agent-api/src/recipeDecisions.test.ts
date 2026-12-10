import { describe, expect, it } from "vitest";
import { dispatch } from "./dispatch";
import type { RecipeDecisionDetail, RecipeDecisionPort } from "./recipeDecisions";
import type { RecipeIssueRecipe } from "./recipeIssues";
import { fakePorts, KEY_FOR, memoryQueue } from "./testPorts";

const HELD = "2d634ce5-b71b-49ce-afe5-f5269a800d2f";
const REVIEW = "6f6b30f7-202c-4d3c-9cb0-4ed4840cafd3";
const TOKEN = "5d2f0c1a-7b3e-4f6a-9c8d-1e2f3a4b5c6d";
const RATIONALE = "Kilden har bare en liste med ingredienser og ingen mengder.";
const REASON = "Stemmer: kildesiden oppgir ingen mengder for noen linje.";

function line(position: number, quantity: number | null): RecipeIssueRecipe["ingredients"][number] {
  return {
    position,
    ingredientId: `ing-${position}`,
    name: `Linje ${position}`,
    displayQuantity: quantity,
    displayUnit: quantity === null ? null : "g",
    countedUnit: null,
    note: null,
    optional: false,
    unspecifiedQuantity: quantity === null,
    section: null,
  };
}

function detail(
  candidateId: string,
  overrides: Partial<RecipeDecisionDetail>,
  quantities: Array<number | null>,
): RecipeDecisionDetail {
  const ingredients = quantities.map((quantity, position) => line(position, quantity));
  return {
    candidateId,
    recipeId: `recipe-${candidateId.slice(0, 4)}`,
    recipeTitle: "Stekt ris",
    status: "blocked_on_ingredients",
    heldBecause: ["For lite kildebelagt data."],
    notes: [],
    skeptic: { status: null, requiredActions: [], findings: [] },
    openIssues: { agentFixable: 0, other: 0 },
    quantities: {
      lines: ingredients.length,
      withQuantity: quantities.filter((item) => item !== null).length,
    },
    source: { title: "Kilde", url: null },
    decision: null,
    rerunInProgress: false,
    unappliedResolutions: 0,
    fingerprint: "v1",
    recipe: {
      title: "Stekt ris",
      servings: 4,
      source: { title: "Kilde", url: null },
      ingredients,
      equipment: [],
      preparationSteps: [],
      cookingSteps: [],
      steps: [],
    },
    sourceIngredientLines: [],
    ...overrides,
  };
}

function setup() {
  const base = fakePorts();
  const { queue, tasks, claim } = memoryQueue(base.ports.queue);
  const recipes = new Map<string, RecipeDecisionDetail>([
    [HELD, detail(HELD, {}, [null, null, null])],
    [
      REVIEW,
      detail(
        REVIEW,
        {
          status: "needs_review",
          recipeTitle: "Gazpacho",
          openIssues: { agentFixable: 2, other: 1 },
        },
        [200, null],
      ),
    ],
  ]);
  let fingerprint = "v1";
  const recorded: Array<{ candidateId: string; notes: string; reviewedBy: string }> = [];
  const port: RecipeDecisionPort = {
    list: async () => [...recipes.values()].map((item) => ({ ...item, fingerprint })),
    get: async (candidateId) => {
      const found = recipes.get(candidateId);
      return found ? { detail: { ...found, fingerprint }, fingerprint } : null;
    },
    publishedRecipe: async (recipeId) =>
      recipeId === "recipe-gazpacho" ? { recipeId, title: "Gazpacho" } : null,
    recordRejection: async (input) => {
      if (input.fingerprint !== fingerprint) {
        return { ok: false, code: "stale_proposal", message: "Endret." };
      }
      const found = recipes.get(input.candidateId);
      if (!found) return { ok: false, code: "not_awaiting", message: "Borte." };
      if (found.decision) return { ok: false, code: "already_decided", message: "Avgjort." };
      recorded.push(input);
      recipes.set(input.candidateId, {
        ...found,
        decision: { decision: "rejected", reviewedBy: input.reviewedBy },
      });
      return { ok: true };
    },
  };
  const ports = { ...base.ports, queue, recipeDecisions: port };
  const taskFor = (kind: string, candidateId: string) =>
    [...tasks.values()].find((task) => task.kind === kind && task.subjectId === candidateId)!;
  const propose = async (proposal: Record<string, unknown>, candidateId = HELD) => {
    const task = taskFor("review_recipe", candidateId);
    claim(task.id);
    return dispatch(ports, KEY_FOR.kunnskap, {
      action: "propose_recipe_decision",
      input: { taskId: task.id, claimToken: TOKEN, proposal, rationale: RATIONALE },
    });
  };
  const review = async (verdict: "approve" | "reject", candidateId = HELD) => {
    const check = [...tasks.values()].find(
      (task) =>
        task.kind === "quality_check" && task.subjectId === candidateId && task.status !== "done",
    )!;
    claim(check.id);
    return dispatch(ports, KEY_FOR.kontroll, {
      action: "review_recipe_decision",
      input: { taskId: check.id, claimToken: TOKEN, verdict, reason: REASON },
    });
  };
  return {
    ports,
    tasks,
    recipes,
    recorded,
    propose,
    review,
    taskFor,
    change: () => {
      fingerprint = "v2";
    },
  };
}

describe("agentkontroll av oppskrifter til vurdering (ADR 0187)", () => {
  it("bare oppskrifter uten problemer trinn C kan løse, legges i kø, og bare av koordinatoren", async () => {
    const { ports, tasks } = setup();
    expect(
      await dispatch(ports, KEY_FOR.kunnskap, { action: "enqueue_recipe_decision_tasks" }),
    ).toMatchObject({ code: "forbidden" });
    expect(
      await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_decision_tasks" }),
    ).toMatchObject({ ok: true, data: { ready: 1, created: 1, notReady: 1 } });
    expect([...tasks.values()].map((task) => [task.kind, task.subjectId])).toEqual([
      ["review_recipe", HELD],
    ]);
    expect(
      await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_decision_tasks" }),
    ).toMatchObject({ ok: true, data: { created: 0, alreadyQueued: 1 } });
  });

  it("en forkasting lagres først når kontrollen godkjenner, med fast grunn i notatet", async () => {
    const { ports, recorded, propose, review } = setup();
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_decision_tasks" });
    expect(await propose({ verdict: "reject", reason: "no_quantities" })).toMatchObject({
      ok: true,
      data: { verdict: "reject", completed: true },
    });
    expect(recorded).toEqual([]);
    expect(await review("approve")).toMatchObject({
      ok: true,
      data: { verdict: "approve", awaitingRerun: true },
    });
    expect(recorded).toHaveLength(1);
    expect(recorded[0]!.notes).toMatch(/^\[Agentkontroll: Kilden oppgir ingen mengder\]/);
    expect(recorded[0]!.reviewedBy).toBe("tråd A (kontrollert av kontroll)");
    const listed = await dispatch(ports, KEY_FOR.les, { action: "list_recipe_decisions" });
    expect(listed).toMatchObject({
      ok: true,
      data: { recipes: [{ candidateId: HELD, readyForDecision: false }, {}] },
    });
  });

  it("koden avviser «ingen mengder» når en linje har mengde, og duplikat uten publisert oppskrift", async () => {
    const { ports, recipes, propose } = setup();
    recipes.set(HELD, detail(HELD, {}, [100, null]));
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_decision_tasks" });
    expect(await propose({ verdict: "reject", reason: "no_quantities" })).toMatchObject({
      code: "reason_not_supported",
    });
    expect(
      await propose({ verdict: "reject", reason: "duplicate", duplicateOfRecipeId: "recipe-x" }),
    ).toMatchObject({ code: "reason_not_supported" });
    expect(
      await propose({ verdict: "reject", reason: "not_a_recipe", duplicateOfRecipeId: "x" }),
    ).toMatchObject({ code: "invalid_input" });
    expect(
      await propose({
        verdict: "reject",
        reason: "duplicate",
        duplicateOfRecipeId: "recipe-gazpacho",
      }),
    ).toMatchObject({ ok: true, data: { verdict: "reject" } });
  });

  it("keep endrer ingenting, og oppskriften vurderes ikke igjen før filene endres", async () => {
    const { ports, recorded, tasks, propose, change } = setup();
    const enqueue = () =>
      dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_decision_tasks" });
    await enqueue();
    expect(await propose({ verdict: "keep" })).toMatchObject({
      ok: true,
      data: { verdict: "keep", completed: true },
    });
    expect([...tasks.values()].some((task) => task.kind === "quality_check")).toBe(false);
    expect(recorded).toEqual([]);
    expect(await enqueue()).toMatchObject({ ok: true, data: { ready: 0, created: 0 } });
    expect(await dispatch(ports, KEY_FOR.les, { action: "list_recipe_decisions" })).toMatchObject({
      ok: true,
      data: { recipes: [{ candidateId: HELD, keptUnchanged: true, readyForDecision: false }, {}] },
    });
    change();
    expect(await enqueue()).toMatchObject({ ok: true, data: { ready: 1, created: 1 } });
  });

  it("endret oppskrift gir nytt forslag i køen i stedet for lagring", async () => {
    const { ports, recorded, tasks, propose, review, change } = setup();
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_decision_tasks" });
    await propose({ verdict: "reject", reason: "no_quantities" });
    change();
    expect(await review("approve")).toMatchObject({ ok: true, data: { verdict: "stale" } });
    expect(recorded).toEqual([]);
    expect(
      [...tasks.values()].filter(
        (task) => task.kind === "review_recipe" && task.status === "pending",
      ),
    ).toHaveLength(1);
  });

  it("lagrede løsninger som ikke er innført, stopper vurderingen til neste kjøring", async () => {
    const { ports, recipes, tasks, propose } = setup();
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_decision_tasks" });
    recipes.set(HELD, { ...recipes.get(HELD)!, unappliedResolutions: 2 });
    expect(await propose({ verdict: "reject", reason: "no_quantities" })).toMatchObject({
      code: "awaiting_rerun",
    });
    expect([...tasks.values()].some((task) => task.kind === "quality_check")).toBe(false);
    expect(
      await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_decision_tasks" }),
    ).toMatchObject({ ok: true, data: { ready: 0 } });
  });

  it("kontrollen kan underkjenne og blokkere til avklaring", async () => {
    const { ports, recorded, tasks, propose, review } = setup();
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_recipe_decision_tasks" });
    await propose({ verdict: "reject", reason: "unsuitable" });
    expect(await review("reject")).toMatchObject({ ok: true, data: { verdict: "reject" } });
    expect(recorded).toEqual([]);
    const again = [...tasks.values()].filter(
      (task) => task.kind === "review_recipe" && task.status === "pending",
    );
    expect(again).toHaveLength(1);
    expect(again[0]!.payload).toMatchObject({ rejected: { reason: REASON } });
  });
});
