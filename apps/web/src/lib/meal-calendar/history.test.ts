import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { loadMealHistory } from "./history";

vi.mock("server-only", () => ({}));
vi.mock("./server", () => ({}));

const ANNE = "00000000-0000-4000-8000-00000000000a";
const FINGERPRINT = "a".repeat(64);

/** En database som svarer med radene til hver tabell, og adressene den ble spurt om. */
function databaseWith(tables: Record<string, unknown[]>) {
  const requests: URL[] = [];
  const client = createClient("http://database.test", "nokkel", {
    global: {
      fetch: async (input) => {
        const url = new URL(String(input));
        requests.push(url);
        return new Response(JSON.stringify(tables[url.pathname.split("/").at(-1)!]));
      },
    },
  });
  return { client, requests };
}

const COOKED = {
  cooked_on: "2027-01-10",
  made_servings: null,
  eaten_servings: null,
  recipe_fingerprint: FINGERPRINT,
  planned_dishes: { meal: "middag" },
  dish_feedback: { minutes: 40 },
};
const LEFTOVERS = {
  used_on: "2027-01-12",
  kind: "eaten",
  servings: 2,
  planned_dishes: null,
  preparations: { planned_dishes: { meal: "middag" } },
};
const SNAPSHOT = {
  fingerprint: FINGERPRINT,
  recipe_id: "rec-falafel",
  servings: 6,
  sides: null,
  comparablePriceNok: 15.2,
};

describe("historikken fra databasen", () => {
  it("henter bare brukerens egne rader, og bare oppskriftsversjonene de peker på", async () => {
    const own = databaseWith({
      preparations: [COOKED, { ...COOKED, cooked_on: "2027-01-11", made_servings: 3 }],
      leftover_uses: [LEFTOVERS],
    });
    const shared = databaseWith({ recipe_snapshots: [SNAPSHOT] });
    const history = await loadMealHistory(own.client, ANNE, shared.client, "2027-01-01");

    expect(own.requests.map(({ searchParams }) => searchParams.get("user_id"))).toEqual([
      `eq.${ANNE}`,
      `eq.${ANNE}`,
    ]);
    expect(shared.requests.map(({ searchParams }) => searchParams.get("fingerprint"))).toEqual([
      `in.(${FINGERPRINT})`,
    ]);
    // Uten et valgt antall gjelder det oppskriften gir.
    expect(history.cooked.map(({ made }) => made)).toEqual([6, 3]);
    expect(history.cooked[0]).toEqual({
      on: "2027-01-10",
      meal: "middag",
      recipeId: "rec-falafel",
      made: 6,
      eaten: null,
      minutes: 40,
      priceNokPerServing: 15.2,
      climateKgPerServing: null,
    });
    expect(history.leftovers).toEqual([
      { on: "2027-01-12", meal: "middag", kind: "eaten", servings: 2 },
    ]);
  });
});
