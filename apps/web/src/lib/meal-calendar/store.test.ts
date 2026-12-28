import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { createMealCalendarStore } from "./store";

vi.mock("server-only", () => ({}));

const ANNE = "00000000-0000-4000-8000-00000000000a";
const DISH = "00000000-0000-4000-8000-0000000000d1";
const COOKED = "00000000-0000-4000-8000-0000000000c1";

/** Kalenderen mot en database som svarer med `body`, og forespørslene den fikk. */
function calendarWith(body: unknown = [], status = 200) {
  const requests: { method: string; url: URL }[] = [];
  const client = createClient("http://database.test", "nokkel", {
    global: {
      fetch: async (url, init) => {
        requests.push({ method: init?.method ?? "GET", url: new URL(String(url)) });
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
    ["ett objekt", { id: COOKED, cooked_on: "2026-12-28" }],
    ["en liste", [{ id: COOKED, cooked_on: "2026-12-28" }]],
  ])("leser registreringen når databasen gir %s", async (_, preparations) => {
    const row = {
      id: DISH,
      planned_on: "2026-12-29",
      meal: "middag",
      recipe_id: "recipe-falafel",
      locked: false,
    };
    const { calendar } = calendarWith([{ ...row, preparations }]);
    expect(await calendar.between("2026-12-28", "2026-12-30")).toMatchObject([
      { id: DISH, cooked: { id: COOKED, on: "2026-12-28" } },
    ]);
  });

  it.each([
    ["P0002", "changed"],
    ["23505", "taken"],
    ["55000", "fixed"],
  ])("forklarer feilkoden %s fra en flytting", async (code, outcome) => {
    const { calendar } = calendarWith({ code, message: "" }, 400);
    expect(await calendar.rearrange([])).toBe(outcome);
  });

  it("melder en ukjent feil videre i stedet for å si at det gikk bra", async () => {
    const { calendar } = calendarWith({ code: "42501", message: "nektet" }, 403);
    await expect(calendar.rearrange([])).rejects.toThrow("nektet");
  });

  it("sier fra når retten ikke lenger er den brukeren ville bytte ut", async () => {
    const { calendar, requests } = calendarWith([]);
    expect(await calendar.replace(DISH, "rec-falafel", "rec-suppe")).toBe("changed");
    expect(Object.fromEntries(requests[0]!.url.searchParams)).toMatchObject({
      user_id: `eq.${ANNE}`,
      id: `eq.${DISH}`,
      recipe_id: "eq.rec-falafel",
    });
  });
});
