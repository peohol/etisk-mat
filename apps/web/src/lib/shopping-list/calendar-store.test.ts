import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { createCalendarShoppingStore } from "./calendar-store";

vi.mock("server-only", () => ({}));

const ANNE = "00000000-0000-4000-8000-00000000000a";
const DISH = "00000000-0000-4000-8000-0000000000d1";
const ONION = { dishId: DISH, ingredientId: "løk", grams: 200 };

/** Lagringen mot en database som svarer med `body`, og forespørslene den fikk. */
function storeWith(body: unknown = null, status = 200) {
  const requests: { method: string; url: URL; prefer: string; body: unknown }[] = [];
  const client = createClient("http://database.test", "nokkel", {
    global: {
      fetch: async (url, init) => {
        requests.push({
          method: init?.method ?? "GET",
          url: new URL(String(url)),
          prefer: new Headers(init?.headers).get("prefer") ?? "",
          body: init?.body ? JSON.parse(String(init.body)) : null,
        });
        return new Response(JSON.stringify(body), { status });
      },
    },
  });
  return { store: createCalendarShoppingStore(client, ANNE), requests };
}

describe("kryssene på handlelista", () => {
  it("gjør aldri et nyere innkjøp mindre når en gammel liste krysses av", async () => {
    const { store, requests } = storeWith();
    expect(await store.buy([ONION, { ...ONION, ingredientId: "salt", grams: null }])).toBe(true);
    const [insert, increase, ...more] = requests;
    expect(insert).toMatchObject({ method: "POST" });
    expect(insert!.prefer).toContain("resolution=ignore-duplicates");
    expect(increase).toMatchObject({ method: "PATCH" });
    expect(Object.fromEntries(increase!.url.searchParams)).toEqual({
      user_id: `eq.${ANNE}`,
      planned_dish_id: `eq.${DISH}`,
      ingredient_id: "eq.løk",
      or: "(grams.is.null,grams.lt.200)",
    });
    expect(more).toEqual([]);
  });

  it("går tilbake til det som var handlet før, når et nytt kryss angres", async () => {
    const { store, requests } = storeWith();
    const other = { ...ONION, dishId: "00000000-0000-4000-8000-0000000000d2" };
    await store.undoBuy([ONION, other], [{ ...ONION, grams: 120 }]);
    expect(requests.map(({ method, body }) => [method, body])).toEqual([
      ["PATCH", { grams: 120 }],
      ["DELETE", null],
    ]);
    expect(requests[0]!.url.searchParams.get("grams")).toBe("lte.200");
    expect(requests[1]!.url.searchParams.get("planned_dish_id")).toBe(`eq.${other.dishId}`);
  });

  it("skiller det som er sjekket hjemme, fra det som er kjøpt", async () => {
    const { store, requests } = storeWith();
    await store.buy([{ ...ONION, atHome: true }]);
    expect(requests.map(({ body }) => body)).toEqual([
      [{ user_id: ANNE, planned_dish_id: DISH, ingredient_id: "løk", grams: 200, at_home: true }],
      { at_home: true },
      { grams: 200 },
    ]);
    const row = { planned_dish_id: DISH, ingredient_id: "løk", grams: 200 };
    expect(await storeWith([row]).store.purchases([DISH])).toEqual([ONION]);
    expect(await storeWith([{ ...row, at_home: true }]).store.purchases([DISH])).toEqual([
      { ...ONION, atHome: true },
    ]);
  });

  it("sier fra når retten er tatt bort, og kaster ved andre feil", async () => {
    const gone = storeWith({ code: "23503", message: "mangler" }, 409);
    expect(await gone.store.buy([ONION])).toBe(false);
    expect(gone.requests).toHaveLength(1);
    await expect(storeWith({ message: "nede" }, 500).store.buy([ONION])).rejects.toThrow(/nede/);
  });
});
