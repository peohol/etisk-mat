import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_INGREDIENT_PREFERENCES,
  type IngredientPreferences,
  type PlannedDish,
} from "@etisk-mat/domain";
import {
  committedIngredients,
  committedRecipeView,
  committedSiteRecipes,
  committedSiteViews,
} from "@/lib/committed-basis";
import { exclusionsOf } from "@/lib/exclusions";
import { plannedSides } from "@/lib/meal-calendar/sides";
import { proposeMenu } from "@/lib/menu-proposal/propose";
import { NO_WISHES } from "@/lib/menu-proposal/wishes";
import { DEFAULT_PREFERENCES } from "@/lib/preferences/types";
import type { AgentCalendar, CalendarRefusal } from "../agent-calendar";
import { createMenuData } from "../menu-data";
import { createMenuServer } from "../server";

/* Verktøyene mot de ekte oppskriftene, med en kalender i minnet. Lagringen er prøvd i agent-calendar.pg.test.ts. */

// En mandag.
const TODAY = "2027-01-04";
const recipes = committedSiteViews();
const bySlug = (slug: string) => recipes.find((view) => view.slug === slug)!;
const SOUP = bySlug("rod-linsesuppe");
const STEW = bySlug("karrigryte-med-potet-og-kikerter");
const DISH = "00000000-0000-4000-8000-000000000001";
const source = {
  recipeById: new Map(committedSiteRecipes().map((recipe) => [recipe.id, recipe])),
  viewOf: committedRecipeView,
};
const planned = (rest: Partial<PlannedDish> = {}): PlannedDish => ({
  id: DISH,
  date: TODAY,
  meal: "middag",
  recipeId: SOUP.id,
  locked: false,
  cooked: null,
  portions: { servings: null, eating: null, leftovers: [] },
  sides: null,
  leftoversOf: null,
  ...rest,
});

const change = vi.fn<AgentCalendar["change"]>();
const undo = vi.fn<AgentCalendar["undo"]>();
const calendarWith = (dishes: PlannedDish[]): AgentCalendar => ({
  today: TODAY,
  version: "v1",
  between: async (from, to) => dishes.filter(({ date }) => date >= from && date <= to),
  settings: async () => ({ tracksCooking: false, blockedRecipeIds: [STEW.id] }),
  propose: async ({ dates, wishes, keep, declined }, { ingredients }) =>
    proposeMenu({
      today: TODAY,
      packages: {
        keepsDaysOf: () => undefined,
        quantityMode: undefined,
        pantry: new Set(),
      },
      dates,
      wishes,
      keep,
      recipes,
      sides: plannedSides(source, exclusionsOf(ingredients)),
      preferences: ingredients,
      targetKcal: null,
      without: new Set(declined),
      planned: dishes,
      ingredientName: (id) => committedIngredients.get(id)?.canonicalName,
    }),
  change,
  undo,
});

async function call(
  name: string,
  args: Record<string, unknown>,
  {
    dishes = [],
    calendar = calendarWith(dishes),
    avoid = {},
  }: {
    dishes?: PlannedDish[];
    calendar?: AgentCalendar | CalendarRefusal;
    avoid?: Partial<IngredientPreferences>;
  } = {},
) {
  const ingredients = { ...EMPTY_INGREDIENT_PREFERENCES, ...avoid };
  const server = createMenuServer(
    async () =>
      createMenuData({
        recipes,
        ingredients: [],
        saved: { ...DEFAULT_PREFERENCES, ingredients },
        sidesFor: async ({ ingredients }) => plannedSides(source, exclusionsOf(ingredients)),
      }),
    async () => calendar,
  );
  const { text, isError } = await server.callTool(name, args);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { isError, text, answer: isError ? null : (JSON.parse(text) as any) };
}
const add = (recipeId: string, date = "2027-01-05") => ({ do: "add", date, recipeId });

describe("kalenderen for KI-agenten", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    change.mockImplementation(async () => ({
      id: DISH,
      version: "v2",
      repeated: false,
      before: {},
      after: {
        ny: { planned_on: "2027-01-05", recipe_id: SOUP.id, locked: false, leftovers_of: null },
      },
    }));
  });

  it("sier hvordan brukeren gir lov, og gjør ingenting uten", async () => {
    for (const [name, args] of [
      ["get_calendar", {}],
      ["propose_dinners", { dates: [TODAY] }],
      ["change_calendar", { version: "v1", changes: [add(SOUP.id)] }],
      ["undo_calendar_change", { changeId: DISH }],
    ] as const) {
      const { isError, text } = await call(name, args, { calendar: "not_allowed" });
      expect(isError, name).toBe(true);
      expect(text).toContain("/konto");
    }
    expect(change).not.toHaveBeenCalled();
    expect(undo).not.toHaveBeenCalled();
  });

  it("viser dagene med tilbehøret som er valgt, også de tomme", async () => {
    const { answer } = await call("get_calendar", { days: 2 }, { dishes: [planned()] });
    expect(answer).toMatchObject({ today: TODAY, version: "v1" });
    expect(answer.days).toHaveLength(2);
    expect(answer.days[0].dishes).toEqual([
      expect.objectContaining({
        dishId: DISH,
        title: SOUP.title,
        status: "planlagt",
        servedWith: ["brød"],
        servings: SOUP.servings,
      }),
    ]);
    expect(answer.days[1]).toEqual({ date: "2027-01-05", day: "tirsdag 5. januar", dishes: [] });
    expect(answer.neverSuggest).toEqual([{ recipeId: STEW.id, title: STEW.title }]);
  });

  it("foreslår den samme menyen som appen, uten å lagre noe", async () => {
    const dates = ["2027-01-05", "2027-01-06", "2027-01-07"];
    const app = proposeMenu({
      today: TODAY,
      packages: {
        keepsDaysOf: () => undefined,
        quantityMode: undefined,
        pantry: new Set(),
      },
      dates,
      wishes: { ...NO_WISHES, vegetarian: 2, maxMinutes: 60 },
      recipes,
      sides: plannedSides(source, exclusionsOf(EMPTY_INGREDIENT_PREFERENCES)),
      preferences: EMPTY_INGREDIENT_PREFERENCES,
      targetKcal: null,
      without: new Set(),
      keep: [],
      planned: [],
      ingredientName: () => undefined,
    });
    if (app.status !== "forslag") throw new Error(app.status);
    const { answer } = await call("propose_dinners", {
      dates,
      wishes: { vegetarian: 2, maxMinutes: 60 },
    });
    expect(answer.status).toBe("forslag, ikke lagret");
    expect(answer.dinners.map(({ recipeId }: { recipeId: string }) => recipeId)).toEqual(
      app.dinners.map(({ recipeId }) => recipeId),
    );
    expect(change).not.toHaveBeenCalled();
    expect((await call("propose_dinners", { dates: ["2027-01-03"] })).isError).toBe(true);
  });

  it("gjør en klar bestilling, og svarer med hva som ble gjort og hvordan det angres", async () => {
    const changes = [add(SOUP.id)];
    const { answer } = await call("change_calendar", { version: "v1", changes });
    expect(change).toHaveBeenCalledWith("v1", changes);
    expect(answer).toMatchObject({
      status: "lagret",
      done: [`La inn «${SOUP.title}» i morgen`],
      changeId: DISH,
      version: "v2",
    });
  });

  it("sender en gjentatt bestilling videre, så databasen kan svare det samme", async () => {
    const dishes = [planned({ date: "2027-01-05" })];
    change.mockResolvedValueOnce({
      id: DISH,
      version: "v1",
      repeated: true,
      before: {},
      after: {},
    });
    const again = { version: "v0", changes: [add(SOUP.id)] };
    const { answer } = await call("change_calendar", again, { dishes });
    expect(answer.status).toBe("alt gjort, ikke gjort på nytt");
    change.mockResolvedValueOnce("changed");
    expect((await call("change_calendar", again, { dishes })).text).toContain("get_calendar");
  });

  it("legger ikke inn noe brukeren unngår, en ukjent rett eller to middager samme dag uten beskjed", async () => {
    const changes = [add(SOUP.id)];
    const lentils = SOUP.allIngredients.find(({ id }) => id.includes("linser"))!.id;
    const avoid = { excludedIngredientIds: [lentils] };
    const refused = await call("change_calendar", { version: "v1", changes }, { avoid });
    expect(refused.text).toContain("unngår");
    expect((await call("change_calendar", { version: "v1", changes: [add("tull")] })).isError).toBe(
      true,
    );
    const dishes = [planned({ date: "2027-01-05", recipeId: STEW.id })];
    const taken = await call("change_calendar", { version: "v1", changes }, { dishes });
    expect(taken.text).toContain(STEW.title);
    expect(change).not.toHaveBeenCalled();

    await call("change_calendar", { version: "v1", changes, ignoreProfile: true }, { avoid });
    await call("change_calendar", { version: "v1", changes, allowSharedDays: true }, { dishes });
    expect(change).toHaveBeenCalledTimes(2);
  });

  it("angrer, og sier fra når brukeren har endret noe siden", async () => {
    undo.mockResolvedValueOnce({ version: "v3" });
    const args = { changeId: DISH };
    expect((await call("undo_calendar_change", args)).answer).toMatchObject({ status: "angret" });
    undo.mockResolvedValueOnce("changed");
    expect((await call("undo_calendar_change", args)).text).toContain("ingenting er angret");
  });
});
