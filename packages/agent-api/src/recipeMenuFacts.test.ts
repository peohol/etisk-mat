import { describe, expect, it } from "vitest";
import type { Recipe, RecipeMenuFacts, StoredMenuFacts } from "@etisk-mat/domain";
import { dispatch } from "./dispatch";
import type { RecipeMenuFactsPort } from "./recipeMenuFacts";
import { fakePorts, KEY_FOR, memoryQueue } from "./testPorts";

const TOKEN = "5d2f0c1a-7b3e-4f6a-9c8d-1e2f3a4b5c6d";
const FACTS: RecipeMenuFacts = {
  mainIngredientIds: ["ing-laks"],
  time: {
    activeMinutes: { low: 14, high: 21 },
    totalMinutes: { low: 30, high: 37 },
    advanceMinutes: 0,
    basis: "Kutte grønnsaker 10 minutter, ovnen 20 minutter.",
  },
  difficulty: { level: "enkel", reason: "Alt settes i ovnen samtidig." },
  cuisine: null,
  leftover: { suitable: true, freezable: null, reason: "Kan spises kald dagen etter." },
  confidence: 0.5,
};

function setup() {
  const base = fakePorts();
  const { queue, tasks, claim, find } = memoryQueue(base.ports.queue);
  const laks = {
    id: "0db662c0-0000-4000-8000-000000000000",
    externalId: "recipe-laks",
    slug: "laks",
    title: "Laks",
    status: "published",
    servings: 4,
    totalTimeMinutes: 20,
    ingredients: [{ ingredientId: "ing-laks" }],
    steps: ["Stek laksen i 20 minutter."],
  } as unknown as Recipe;
  const recipes = [
    laks,
    { ...laks, id: "kladd", externalId: undefined, slug: "kladd", status: "draft" } as Recipe,
  ];
  const rows: StoredMenuFacts[] = [];
  const recipeMenuFacts: RecipeMenuFactsPort = {
    list: async (recipeId) =>
      rows.filter(
        (row) => row.status !== "replaced" && (recipeId === undefined || row.recipeId === recipeId),
      ),
    propose: async ({ recipeId, facts, basis, stepsVersion, proposedBy }) => {
      const waiting = rows.find((row) => row.status === "awaiting_review");
      if (waiting) return { created: false, stored: waiting };
      const stored: StoredMenuFacts = {
        id: `00000000-0000-4000-8000-${String(rows.length + 1).padStart(12, "0")}`,
        recipeId,
        facts,
        basis,
        stepsVersion,
        status: "awaiting_review",
        proposedBy,
        proposedAt: `2027-01-01T12:00:0${rows.length}.000Z`,
        reviewedBy: null,
        reviewedAt: null,
        reviewNote: null,
      };
      rows.push(stored);
      return { created: true, stored };
    },
    review: async ({ id, approve, reviewedBy, note }) => {
      const row = rows.find((candidate) => candidate.id === id);
      if (row?.status !== "awaiting_review") return { ok: false, code: "already_decided" };
      if (approve) for (const old of rows) if (old.status === "approved") old.status = "replaced";
      Object.assign(row, {
        status: approve ? "approved" : "rejected",
        reviewedBy,
        reviewNote: note,
        reviewedAt: "2027-01-01T13:00:00.000Z",
      });
      return { ok: true };
    },
  };
  const ports = {
    ...base.ports,
    queue,
    recipeMenuFacts,
    content: { ...base.ports.content, listRecipes: async () => recipes },
  };
  const call = async (role: keyof typeof KEY_FOR, action: string, input: object) => {
    const result = await dispatch(ports, KEY_FOR[role], { action, input });
    return result as unknown as { ok: boolean; code?: string; data?: Record<string, never> };
  };
  const detail = async () =>
    (await call("les", "list_recipe_menu_facts", { recipe: "laks" })).data as unknown as {
      state: string;
      recipeVersion: string;
      approved: { facts: RecipeMenuFacts; warnings: string[] } | null;
      lastRejected: { reviewNote: string } | null;
    };
  const propose = async (facts: unknown = FACTS, extra: object = {}) =>
    call("kunnskap", "propose_recipe_menu_facts", {
      recipe: "laks",
      recipeVersion: (await detail()).recipeVersion,
      facts,
      ...extra,
    });
  const review = (verdict: "approve" | "reject") => {
    const task = [...tasks.values()].find(({ status }) => status === "pending")!;
    claim(task.id);
    return call("kontroll", "review_recipe_menu_facts", {
      taskId: task.id,
      claimToken: TOKEN,
      verdict,
      reason: "Mitt eget anslag er 15–25 minutter aktiv tid.",
    });
  };
  return { laks, rows, tasks, find, call, detail, propose, review };
}

describe("opplysninger om retter", () => {
  it("viser ingenting før en annen agent har godkjent forslaget", async () => {
    const { detail, propose, review, rows, find, laks } = setup();
    expect((await detail()).state).toBe("missing");
    const proposed = await propose();
    expect(proposed.ok).toBe(true);
    // Kilden sier 20 minutter, så kontrolløren får vite om avviket.
    expect(proposed.data!.warnings).toEqual(["Kilden oppgir 20 minutter, og anslaget er 30–37."]);
    expect(await detail()).toMatchObject({ state: "awaiting_review", approved: null });
    expect(find("quality_check", laks.id)).toHaveLength(1);

    expect((await review("approve")).data).toMatchObject({ verdict: "approve", completed: true });
    expect(await detail()).toMatchObject({ state: "approved", approved: { facts: FACTS } });
    expect(rows[0]!.recipeId).toBe("recipe-laks");
  });

  it("holder rollene fra hverandre", async () => {
    const { call, propose, detail, tasks } = setup();
    const recipeVersion = (await detail()).recipeVersion;
    const input = { recipe: "laks", recipeVersion, facts: FACTS };
    for (const role of ["les", "kontroll", "bilder"] as const) {
      expect(await call(role, "propose_recipe_menu_facts", input)).toMatchObject({
        code: "forbidden",
      });
    }
    await propose();
    const [task] = [...tasks.values()];
    for (const role of ["les", "kunnskap", "koordinator"] as const) {
      expect(
        await call(role, "review_recipe_menu_facts", {
          taskId: task!.id,
          claimToken: TOKEN,
          verdict: "approve",
          reason: "Dette er mitt eget forslag.",
        }),
      ).toMatchObject({ code: "forbidden" });
    }
  });

  it("avviser ugyldige felt, feil hovedråvare og forslag til en eldre versjon", async () => {
    const { propose, call, rows } = setup();
    expect((await propose({ ...FACTS, smak: "god" })).ok).toBe(false);
    expect(await propose({ ...FACTS, mainIngredientIds: ["ing-torsk"] })).toMatchObject({
      code: "invalid_facts",
    });
    expect(await propose(FACTS, { recipeVersion: "gammel" })).toMatchObject({
      code: "recipe_changed",
    });
    expect(
      await call("kunnskap", "propose_recipe_menu_facts", {
        recipe: "kladd",
        recipeVersion: "x",
        facts: FACTS,
      }),
    ).toMatchObject({ code: "not_published" });
    expect(rows).toEqual([]);
  });

  it("lar det godkjente gjelde til en rettelse er godkjent, og viser begrunnelsen for en underkjenning", async () => {
    const { propose, review, detail, rows } = setup();
    await propose();
    await review("approve");
    await propose({ ...FACTS, time: null });
    expect(await propose()).toMatchObject({ code: "awaiting_review" });
    await review("reject");
    expect(await detail()).toMatchObject({
      state: "approved",
      approved: { facts: { time: FACTS.time } },
      lastRejected: { reviewNote: "Mitt eget anslag er 15–25 minutter aktiv tid." },
    });
    await propose({ ...FACTS, time: null });
    await review("approve");
    expect((await detail()).approved!.facts.time).toBeNull();
    expect(rows.map(({ status }) => status)).toEqual(["replaced", "rejected", "approved"]);
  });

  it("gjelder ikke lenger når oppskriften endres, verken godkjent eller til kontroll", async () => {
    const { laks, propose, review, detail } = setup();
    await propose();
    laks.servings = 2;
    expect((await review("approve")).data).toMatchObject({ verdict: "stale" });
    expect((await detail()).state).toBe("missing");
    await propose();
    await review("approve");
    laks.servings = 4;
    expect((await detail()).state).toBe("outdated");
  });

  it("sier fra når stegene er skrevet om, men lar vurderingen gjelde", async () => {
    const { laks, propose, review, call, detail } = setup();
    await propose();
    await review("approve");
    const listed = async () =>
      (await call("les", "list_recipe_menu_facts", {})).data!.recipes as unknown;
    expect(await listed()).toMatchObject([{ state: "approved", stepsChanged: false }]);
    const before = (await detail()).recipeVersion;
    laks.steps = ["Del laksen, og stek den i 20 minutter."];
    expect(await listed()).toMatchObject([{ state: "approved", stepsChanged: true }]);
    expect(await propose(FACTS, { recipeVersion: before })).toMatchObject({
      code: "recipe_changed",
    });
  });

  it("lister bare publiserte oppskrifter", async () => {
    const { call } = setup();
    const { data } = await call("koordinator", "list_recipe_menu_facts", {});
    expect(data!.recipes).toMatchObject([{ slug: "laks", state: "missing" }]);
  });
});
