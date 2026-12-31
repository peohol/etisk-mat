import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addOwnItem,
  previewShopping,
  removeOwnItems,
  saveShoppingWeekdays,
  setBought,
} from "./actions";

const store = vi.hoisted(() => ({
  buy: vi.fn(),
  undoBuy: vi.fn(),
  setWeekdays: vi.fn(),
  addItem: vi.fn(),
  removeItems: vi.fn(),
}));
const session = vi.hoisted(() => ({ store: null as unknown }));
const revalidatePath = vi.hoisted(() => vi.fn());
const previewShoppingChanges = vi.hoisted(() => vi.fn());

vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/lib/shopping-list/calendar-shopping", () => ({
  calendarShopping: async () => session.store,
  previewShoppingChanges,
}));

const DISH = "00000000-0000-4000-8000-0000000000d1";
const OTHER = "00000000-0000-4000-8000-0000000000d2";
const ONION = [
  { dishId: DISH, ingredientId: "løk", grams: 200 },
  { dishId: OTHER, ingredientId: "løk", grams: 150 },
];

describe("endringer på handlelista", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    session.store = store;
    store.buy.mockResolvedValue(true);
  });

  it("krysser av varen for alle rettene som trenger den, uten at siden hopper", async () => {
    expect(await setBought(ONION, true)).toEqual({});
    expect(store.buy).toHaveBeenCalledWith(ONION);
    expect(await setBought(ONION, false)).toEqual({});
    expect(store.undoBuy).toHaveBeenCalledWith(ONION, []);
    const before = [{ ...ONION[0]!, grams: 100 }];
    expect(await setBought(ONION, false, before)).toEqual({});
    expect(store.undoBuy).toHaveBeenLastCalledWith(ONION, before);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("sier fra og henter lista på nytt når retten er tatt bort imens", async () => {
    store.buy.mockResolvedValue(false);
    expect((await setBought(ONION, true)).error).toMatch(/Kalenderen er endret/);
    expect(revalidatePath).toHaveBeenCalledWith("/handleliste");
  });

  it("avviser det som ikke kan komme fra lista", async () => {
    const mixed = [ONION[0]!, { ...ONION[1]!, ingredientId: "ris" }];
    for (const result of [
      setBought(mixed, true),
      setBought([], true),
      setBought(ONION, false, [mixed[1]!]),
      saveShoppingWeekdays([0]),
      addOwnItem(DISH, "   "),
      addOwnItem("ikke-en-id", "Tørkerull"),
      removeOwnItems([]),
    ]) {
      expect((await result).error).toBeDefined();
    }
    for (const write of Object.values(store)) expect(write).not.toHaveBeenCalled();
  });

  it("lagrer ingenting uten innlogging, og skjuler ikke en feil", async () => {
    session.store = null;
    expect((await addOwnItem(DISH, "Tørkerull")).error).toMatch(/ikke tilgjengelig/);
    session.store = store;
    vi.spyOn(console, "error").mockImplementation(() => {});
    store.addItem.mockRejectedValue(new Error("nede"));
    expect((await addOwnItem(DISH, "Tørkerull")).error).toMatch(/Klarte ikke å lagre/);
  });

  it("skiller ingen forskjell fra en forskjell som ikke kunne regnes ut", async () => {
    previewShoppingChanges.mockResolvedValueOnce([]);
    expect(await previewShopping({ kind: "remove", id: DISH })).toEqual({ trips: [] });
    vi.spyOn(console, "error").mockImplementation(() => {});
    previewShoppingChanges.mockRejectedValueOnce(new Error("nede"));
    expect(await previewShopping({ kind: "remove", id: DISH })).toEqual({ trips: null });
    expect((await previewShopping({ kind: "remove", id: "ikke-en-id" })).error).toBeDefined();
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
