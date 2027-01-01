import { addDays, moveTo, seenPortions, type PlannedDish } from "@etisk-mat/domain";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { todayInNorway } from "@/lib/meal-calendar/dates";
import type { MealCalendarStore } from "@/lib/meal-calendar/store";
import {
  blockDish,
  eatPlannedLeftovers,
  handleLeftovers,
  markCooked,
  moveDishes,
  saveFeedback,
  setDishSides,
  setPortions,
} from "./actions";

const account = vi.hoisted(() => ({ preferences: vi.fn(), sides: vi.fn() }));
const calendar = vi.hoisted(() => ({
  find: vi.fn(),
  markCooked: vi.fn(),
  undoCooked: vi.fn(),
  rearrange: vi.fn(),
  setPortions: vi.fn(),
  setSides: vi.fn(),
  useLeftovers: vi.fn(),
  saveFeedback: vi.fn(),
  setBlocked: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/app/konto/preferences-actions", () => ({ loadPreferences: account.preferences }));
vi.mock("@/lib/meal-calendar/server", () => ({
  mealCalendar: async () => calendar,
  loadPlannedSides: account.sides,
}));
vi.mock("@/lib/meal-calendar/snapshot", () => ({
  recipeSnapshot: ({ id }: { id: string }) => ({ fingerprint: `avtrykk-${id}` }),
}));
vi.mock("@/lib/meal-calendar/store", () => ({ saveRecipeSnapshot: vi.fn() }));
vi.mock("@/lib/recipe-visibility", () => ({ loadVisibleRecipeViews: vi.fn() }));
vi.mock("@/lib/recipe-data", () => ({
  publishedRecipeViews: async () => [{ id: "rec-falafel" }, { id: "rec-pizza" }],
}));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({}) }));

beforeEach(() => {
  vi.resetAllMocks();
  account.preferences.mockResolvedValue({});
  account.sides.mockResolvedValue({ mealOf: () => undefined });
});

const TODAY = todayInNorway();
const DISH: PlannedDish = {
  id: "00000000-0000-4000-8000-0000000000d1",
  date: TODAY,
  meal: "middag",
  recipeId: "rec-falafel",
  locked: false,
  cooked: null,
  portions: { servings: null, eating: null, leftovers: [] },
  sides: null,
  leftoversOf: null,
};
const COOKED = { id: "00000000-0000-4000-8000-0000000000c1", on: TODAY, used: 0, feedback: null };

describe("«Ferdig!» gjelder retten brukeren lagde", () => {
  const {
    find,
    markCooked: save,
    undoCooked,
  } = vi.mocked(calendar as unknown as MealCalendarStore);

  beforeEach(() => {
    save.mockResolvedValue(true);
  });

  it("registrerer den", async () => {
    find.mockResolvedValueOnce(DISH).mockResolvedValueOnce({ ...DISH, cooked: COOKED });
    expect(await markCooked(DISH.id, "rec-falafel", TODAY)).toMatchObject({ cookedId: COOKED.id });
    expect(save).toHaveBeenCalledWith(DISH.id, TODAY, "avtrykk-rec-falafel");
  });

  it("registrerer ingenting når retten er byttet ut på en annen enhet", async () => {
    find.mockResolvedValue({ ...DISH, recipeId: "rec-pizza" });
    expect(await markCooked(DISH.id, "rec-falafel", TODAY)).toEqual({
      error: expect.stringContaining("byttet ut"),
    });
    expect(save).not.toHaveBeenCalled();
  });

  it("tar registreringen tilbake når retten byttes ut akkurat da", async () => {
    find
      .mockResolvedValueOnce(DISH)
      .mockResolvedValueOnce({ ...DISH, recipeId: "rec-pizza", cooked: COOKED });
    expect(await markCooked(DISH.id, "rec-falafel", TODAY)).toEqual({
      error: expect.stringContaining("byttet ut"),
    });
    expect(undoCooked).toHaveBeenCalledWith(COOKED.id);
  });

  it("tar registreringen tilbake når tilbehøret endres akkurat da", async () => {
    find.mockResolvedValueOnce(DISH).mockResolvedValueOnce({ ...DISH, sides: [], cooked: COOKED });
    expect(await markCooked(DISH.id, "rec-falafel", TODAY)).toEqual({
      error: expect.stringContaining("Tilbehøret er endret"),
    });
    expect(undoCooked).toHaveBeenCalledWith(COOKED.id);
  });

  it("registrerer ingenting når vi ikke vet hvilket tilbehør retten hadde", async () => {
    find.mockResolvedValue(DISH);
    account.sides.mockRejectedValueOnce(new Error("nede"));
    expect(await markCooked(DISH.id, "rec-falafel", TODAY)).toHaveProperty("error");
    account.preferences.mockResolvedValueOnce(null);
    expect(await markCooked(DISH.id, "rec-falafel", TODAY)).toHaveProperty("error");
    expect(save).not.toHaveBeenCalled();
  });
});

describe("porsjoner og rester", () => {
  const {
    find,
    rearrange,
    setPortions: save,
    useLeftovers: use,
  } = vi.mocked(calendar as unknown as MealCalendarStore);
  const YESTERDAY = addDays(TODAY, -1);
  /** Laget i går: seks porsjoner, to spist, to lagt på i dag og to som ikke er lagt på noen dag. */
  const source: PlannedDish = {
    ...DISH,
    date: YESTERDAY,
    cooked: { ...COOKED, on: YESTERDAY },
    portions: { servings: 6, eating: 2, leftovers: [{ date: TODAY, servings: 2 }] },
  };
  const leftovers: PlannedDish = {
    ...DISH,
    id: "00000000-0000-4000-8000-0000000000d2",
    portions: { servings: null, eating: 2, leftovers: [] },
    leftoversOf: { dishId: DISH.id, date: YESTERDAY, cooked: source.cooked, eaten: null },
  };
  const seen = { id: leftovers.id, recipeId: leftovers.recipeId, date: leftovers.date };

  beforeEach(() => {
    save.mockResolvedValue("done");
    rearrange.mockResolvedValue("done");
    use.mockResolvedValue({ outcome: "done", useId: COOKED.id });
  });

  it("lar restene legges på dag fire, men ikke senere", async () => {
    find.mockResolvedValue(source);
    const on = (days: number) =>
      setPortions(seenPortions(source), {
        ...source.portions,
        leftovers: [{ date: addDays(YESTERDAY, days), servings: 2 }],
      });
    expect(await on(4)).toEqual({});
    expect(await on(5)).toEqual({ error: expect.stringContaining("fire dagene") });
    expect(save).toHaveBeenCalledTimes(1);

    find.mockResolvedValue(leftovers);
    const move = (days: number) => moveDishes([moveTo(seen, addDays(YESTERDAY, days))]);
    expect(await move(4)).toEqual({});
    expect(await move(5)).toEqual({ error: expect.stringContaining("fire dagene") });
    expect(rearrange).toHaveBeenCalledTimes(1);
  });

  it("lagrer aldri at det er spist mer enn det er laget", async () => {
    find.mockResolvedValue({ ...source, cooked: { ...source.cooked!, used: 3 } });
    expect(await setPortions(seenPortions(source), source.portions)).toHaveProperty("error");
    expect(save).not.toHaveBeenCalled();
  });

  it("registrerer restene som lå på en dag, med antallet derfra", async () => {
    find.mockResolvedValue(leftovers);
    expect(await eatPlannedLeftovers(seen)).toEqual({ useId: COOKED.id });
    expect(use).toHaveBeenCalledWith({
      cookedId: COOKED.id,
      dishId: leftovers.id,
      kind: "eaten",
      on: TODAY,
      servings: 2,
    });
  });

  it("registrerer ikke rester av en rett som ikke er laget", async () => {
    find.mockResolvedValue({
      ...leftovers,
      leftoversOf: { ...leftovers.leftoversOf!, cooked: null },
    });
    expect(await eatPlannedLeftovers(seen)).toEqual({ error: expect.stringContaining("laget") });
    expect(use).not.toHaveBeenCalled();
  });

  it("bruker bare restene brukeren så, og ikke dem som er lagt på en dag", async () => {
    find.mockResolvedValue(source);
    expect(await handleLeftovers(DISH.id, 4, "discarded", 4)).toHaveProperty("error");
    expect(use).not.toHaveBeenCalled();
    expect(await handleLeftovers(DISH.id, 2, "discarded", 2)).toEqual({ useId: COOKED.id });
  });
});

describe("statistikk og forslag", () => {
  const { saveFeedback: save, setBlocked } = vi.mocked(calendar as unknown as MealCalendarStore);
  const VERSION = "00000000-0000-4000-8000-0000000000f1";
  const feedback = { minutes: 45, difficulty: "easy", taste: 4 } as const;

  it("gir notatet tilbake når retten alt er registrert, og ingenting for en ny registrering", async () => {
    const { find, markCooked: register } = vi.mocked(calendar as unknown as MealCalendarStore);
    const saved = { ...feedback, version: VERSION };
    find.mockResolvedValueOnce({ ...DISH, cooked: { ...COOKED, feedback: saved } });
    expect(await markCooked(DISH.id, "rec-falafel", TODAY)).toMatchObject({ feedback: saved });
    expect(register).not.toHaveBeenCalled();

    // Angret og registrert på nytt: notatet ble slettet med den forrige matlagingen.
    register.mockResolvedValue(true);
    find.mockResolvedValueOnce(DISH).mockResolvedValueOnce({ ...DISH, cooked: COOKED });
    expect(await markCooked(DISH.id, "rec-falafel", TODAY)).toMatchObject({ feedback: null });
  });

  it("overskriver ikke et nyere notat", async () => {
    save.mockResolvedValue({ outcome: "changed", version: null });
    expect(await saveFeedback(COOKED.id, VERSION, feedback)).toEqual({
      error: expect.stringContaining("annen enhet"),
    });
  });

  it.each([{ taste: 6 }, { taste: 0 }, { minutes: 0 }, { minutes: 1.5 }])(
    "avviser %o",
    async (change) => {
      expect(await saveFeedback(COOKED.id, null, { ...feedback, ...change })).toHaveProperty(
        "error",
      );
      expect(save).not.toHaveBeenCalled();
    },
  );

  it("lar «Ikke foreslå igjen» oppheves også når oppskriften er borte", async () => {
    expect(await blockDish("rec-borte", true)).toHaveProperty("error");
    expect(setBlocked).not.toHaveBeenCalled();
    expect(await blockDish("rec-borte", false)).toEqual({});
    expect(await blockDish("rec-falafel", true)).toEqual({});
    expect(setBlocked.mock.calls).toEqual([
      ["rec-borte", false],
      ["rec-falafel", true],
    ]);
  });
});

describe("tilbehøret til en rett", () => {
  const { setSides } = vi.mocked(calendar as unknown as MealCalendarStore);
  const seen = { id: DISH.id, recipeId: DISH.recipeId, date: DISH.date };

  it("lagres bare når kalenderen er slik brukeren så den", async () => {
    setSides.mockResolvedValueOnce("done").mockResolvedValueOnce("changed");
    expect(await setDishSides(seen, null, ["ris"])).toEqual({});
    expect(setSides).toHaveBeenCalledWith(seen, null, ["ris"]);
    expect((await setDishSides(seen, null, [])).error).toMatch("endret i mellomtiden");
  });

  it("kan bare være noe appen kjenner", async () => {
    expect((await setDishSides(seen, null, ["sjokolade"])).error).toBeDefined();
    expect(setSides).not.toHaveBeenCalled();
  });
});
