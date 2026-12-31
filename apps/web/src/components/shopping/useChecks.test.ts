import { describe, expect, it, vi } from "vitest";
import type { ShoppingItem } from "@/lib/shopping-list/aggregate";
import { checkable, serverState } from "./useChecks";

vi.mock("next/navigation", () => ({ useRouter: vi.fn() }));

const onion = (change: Partial<ShoppingItem> = {}): ShoppingItem => ({
  ingredientId: "løk",
  name: "Løk",
  category: "grønnsak",
  checked: false,
  grams: 320,
  ...change,
});
const state = (item: ShoppingItem) => serverState([checkable(item)]);

describe("kryss som bare er satt på siden", () => {
  it("gjelder så lenge serveren sier det samme", () => {
    expect(state(onion())).toBe(state(onion()));
  });

  it("forkastes når det trengs mer, selv om varen fortsatt ikke er krysset av på serveren", () => {
    expect(state(onion({ grams: 480, boughtGrams: 320 }))).not.toBe(state(onion()));
    expect(state(onion({ checked: true }))).not.toBe(state(onion()));
  });
});
