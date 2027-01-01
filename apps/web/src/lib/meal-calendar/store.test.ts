import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { createMealCalendarStore } from "./store";

vi.mock("server-only", () => ({}));

const ANNE = "00000000-0000-4000-8000-00000000000a";
const DISH = "00000000-0000-4000-8000-0000000000d1";
const COOKED = "00000000-0000-4000-8000-0000000000c1";

const ROW = {
  id: DISH,
  planned_on: "2026-12-28",
  meal: "middag",
  recipe_id: "rec-falafel",
  locked: false,
  servings: null,
  eating_servings: null,
  leftovers_of: null,
  sides: null,
  preparations: null,
  leftover_uses: null,
};
const COOKED_ROW = {
  id: COOKED,
  cooked_on: "2026-12-28",
  made_servings: null,
  eaten_servings: null,
  leftover_uses: [],
  dish_feedback: null,
};

/** Kalenderen mot en database som svarer med `body`, og forespørslene den fikk. */
function calendarWith(body: unknown = [], status = 200) {
  const requests: { method: string; url: URL; body?: unknown }[] = [];
  const client = createClient("http://database.test", "nokkel", {
    global: {
      fetch: async (url, init) => {
        requests.push({
          method: init?.method ?? "GET",
          url: new URL(String(url)),
          ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}),
        });
        return new Response(JSON.stringify(body), { status });
      },
    },
  });
  return { calendar: createMealCalendarStore(client, ANNE), requests };
}

describe("lagringen av måltidskalenderen", () => {
  it("angrer akkurat den registreringen brukeren så, ikke en nyere for samme rett", async () => {
    const { calendar, requests } = calendarWith();
    await calendar.undoCooked(COOKED);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ method: "DELETE" });
    expect(Object.fromEntries(requests[0]!.url.searchParams)).toEqual({
      user_id: `eq.${ANNE}`,
      id: `eq.${COOKED}`,
    });
  });

  it.each([
    ["ett objekt", COOKED_ROW],
    ["en liste", [COOKED_ROW]],
  ])("leser registreringen når databasen gir %s", async (_, preparations) => {
    const { calendar } = calendarWith([{ ...ROW, planned_on: "2026-12-29", preparations }]);
    expect(await calendar.between("2026-12-28", "2026-12-30")).toMatchObject([
      { id: DISH, cooked: { id: COOKED, on: "2026-12-28" } },
    ]);
  });

  it("kobler restene til retten de kommer fra, også når den ligger utenfor perioden", async () => {
    const source = {
      ...ROW,
      servings: 6,
      eating_servings: 3,
      preparations: {
        ...COOKED_ROW,
        made_servings: 7,
        eaten_servings: 2,
        leftover_uses: [{ servings: 1 }, { servings: 1 }],
      },
    };
    const meal = (id: string, planned_on: string, leftover_uses: unknown) => ({
      ...ROW,
      id: `00000000-0000-4000-8000-0000000000${id}`,
      planned_on,
      eating_servings: 2,
      leftovers_of: DISH,
      leftover_uses,
    });
    const eaten = meal("a1", "2026-12-29", { id: COOKED, used_on: "2026-12-29" });
    const waiting = meal("a2", "2026-12-30", null);
    const { calendar } = calendarWith([source, eaten, waiting]);
    const cooked = { id: COOKED, on: "2026-12-28" };
    // Tallene er det som ble laget og spist, ikke det som var planlagt.
    expect(await calendar.between("2026-12-28", "2026-12-30")).toMatchObject([
      {
        cooked: { ...cooked, used: 2 },
        portions: { servings: 7, eating: 2, leftovers: [{ date: "2026-12-30", servings: 2 }] },
        leftoversOf: null,
      },
      { portions: { eating: 2 }, leftoversOf: { dishId: DISH, cooked, eaten: { id: COOKED } } },
      { portions: { eating: 2 }, leftoversOf: { dishId: DISH, cooked, eaten: null } },
    ]);
  });

  it.each([
    ["P0002", "changed"],
    ["23514", "changed"],
    ["23505", "taken"],
    ["55000", "fixed"],
  ])("forklarer feilkoden %s fra en flytting", async (code, outcome) => {
    const { calendar } = calendarWith({ code, message: "" }, 400);
    expect(await calendar.rearrange([])).toBe(outcome);
  });

  it("legger inn flere retter i én forespørsel, alltid på brukeren selv", async () => {
    const { calendar, requests } = calendarWith([ROW]);
    const dishes = ["2026-12-28", "2026-12-29"].map(
      (date) => ({ date, meal: "middag", recipeId: "rec-falafel" }) as const,
    );
    expect(await calendar.addAll(dishes)).toEqual({
      outcome: "done",
      added: [{ id: DISH, date: "2026-12-28", recipeId: "rec-falafel" }],
    });
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      method: "POST",
      body: dishes.map(({ date }) => ({ user_id: ANNE, planned_on: date })),
    });
  });

  it("sletter bare brukerens egen historikk, og matlagingen før retten", async () => {
    const { calendar, requests } = calendarWith();
    await calendar.clearHistory("2026-12-30");
    expect(
      requests.map(({ method, url }) => [
        method,
        url.pathname.split("/").at(-1),
        Object.fromEntries(url.searchParams),
      ]),
    ).toEqual([
      ["DELETE", "agent_calendar_changes", { user_id: `eq.${ANNE}` }],
      ["DELETE", "preparations", { user_id: `eq.${ANNE}` }],
      ["DELETE", "planned_dishes", { user_id: `eq.${ANNE}`, planned_on: "lt.2026-12-30" }],
    ]);
  });

  it("melder en ukjent feil videre i stedet for å si at det gikk bra", async () => {
    const { calendar } = calendarWith({ code: "42501", message: "nektet" }, 403);
    await expect(calendar.rearrange([])).rejects.toThrow("nektet");
  });

  const seen = { id: DISH, recipeId: "rec-falafel", date: "2026-12-28" };
  const asSeen = {
    user_id: `eq.${ANNE}`,
    id: `eq.${DISH}`,
    recipe_id: "eq.rec-falafel",
    planned_on: "eq.2026-12-28",
  };

  it("bytter ut og låser bare retten brukeren så", async () => {
    const { calendar, requests } = calendarWith([]);
    expect(await calendar.replace(seen, "rec-suppe", null)).toBe("changed");
    expect(await calendar.setLocked(seen, true)).toBe("changed");
    for (const { method, url } of requests) {
      expect(method).toBe("PATCH");
      expect(Object.fromEntries(url.searchParams)).toMatchObject(asSeen);
    }
  });

  it("nullstiller tilbehøret når retten byttes ut", async () => {
    const { calendar, requests } = calendarWith([{ id: DISH }]);
    expect(await calendar.replace(seen, "rec-suppe", null)).toBe("done");
    expect(requests[0]!.body).toEqual({ recipe_id: "rec-suppe", sides: null });
  });

  it.each([
    ["standarden", null, "is.null"],
    ["et valg", ["ris", "kal"], "eq.{ris,kal}"],
    ["uten tilbehør", [], "eq.{}"],
  ])("endrer bare tilbehøret når det er %s brukeren så", async (_, before, filter) => {
    const { calendar, requests } = calendarWith([]);
    expect(await calendar.setSides(seen, before, ["erter"])).toBe("changed");
    expect(requests[0]!.body).toEqual({ sides: ["erter"] });
    expect(Object.fromEntries(requests[0]!.url.searchParams)).toMatchObject({
      ...asSeen,
      sides: filter,
    });
  });

  it.each([
    ["er byttet ut", { recipe_id: "rec-suppe", locked: false }, "changed"],
    ["er låst", { recipe_id: "rec-falafel", locked: true }, "fixed"],
    ["alt er borte", null, "done"],
  ])("fjerner ikke en annen rett når den brukeren så, %s", async (_, change, outcome) => {
    const requests: { method: string; url: URL; body?: unknown }[] = [];
    const client = createClient("http://database.test", "nokkel", {
      global: {
        fetch: async (url, init) => {
          const method = init?.method ?? "GET";
          requests.push({ method, url: new URL(String(url)) });
          const found = method === "GET" && change ? [{ ...ROW, ...change }] : [];
          return new Response(JSON.stringify(found), { status: 200 });
        },
      },
    });
    expect(await createMealCalendarStore(client, ANNE).remove(seen)).toBe(outcome);
    const [removal] = requests;
    expect(removal?.method).toBe("DELETE");
    expect(Object.fromEntries(removal!.url.searchParams)).toMatchObject({
      ...asSeen,
      locked: "eq.false",
    });
  });

  it("fører ingen statistikk før brukeren har slått det på", async () => {
    const { calendar } = calendarWith([]);
    expect(await calendar.settings()).toEqual({ tracksCooking: false, blockedRecipeIds: [] });
  });

  it("endrer bare notatet brukeren så, og sletter det når det tømmes", async () => {
    const version = "00000000-0000-4000-8000-0000000000f1";
    const { calendar, requests } = calendarWith([]);
    const note = { minutes: 45, difficulty: null, taste: null };
    expect(await calendar.saveFeedback(COOKED, version, note)).toMatchObject({
      outcome: "changed",
    });
    const empty = { ...note, minutes: null };
    expect(await calendar.saveFeedback(COOKED, version, empty)).toMatchObject({
      outcome: "changed",
    });
    expect(requests.map(({ method }) => method)).toEqual(["PATCH", "DELETE"]);
    for (const { url } of requests) {
      expect(Object.fromEntries(url.searchParams)).toMatchObject({
        user_id: `eq.${ANNE}`,
        preparation_id: `eq.${COOKED}`,
        version: `eq.${version}`,
      });
    }
  });
});
