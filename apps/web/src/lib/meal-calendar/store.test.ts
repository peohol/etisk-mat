import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { createMealCalendarStore } from "./store";

vi.mock("server-only", () => ({}));

const ANNE = "00000000-0000-4000-8000-00000000000a";
const DISH = "00000000-0000-4000-8000-0000000000d1";
const COOKED = "00000000-0000-4000-8000-0000000000c1";

/** Kalenderen mot en database som svarer med `body`, og forespørslene den fikk. */
function calendarWith(body: unknown = []) {
  const requests: { method: string; url: URL }[] = [];
  const client = createClient("http://database.test", "nokkel", {
    global: {
      fetch: async (url, init) => {
        requests.push({ method: init?.method ?? "GET", url: new URL(String(url)) });
        return new Response(JSON.stringify(body), { status: 200 });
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
    const row = { id: DISH, planned_on: "2026-12-29", meal: "middag", recipe_id: "recipe-falafel" };
    const { calendar } = calendarWith([{ ...row, preparations }]);
    expect(await calendar.between("2026-12-28", "2026-12-30")).toMatchObject([
      { id: DISH, cooked: { id: COOKED, on: "2026-12-28" } },
    ]);
  });
});
