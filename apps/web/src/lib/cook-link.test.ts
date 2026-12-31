import { describe, expect, it } from "vitest";
import { cookChoices, cookedServings, cookHref } from "./cook-link";

describe("valgene som følger med til matlagingsmodusen", () => {
  it("er de samme på begge sider av lenken", () => {
    const choices = { servings: 6, targetKcal: 550, quantityMode: "exact" } as const;
    const query = new URL(cookHref("frittata", choices), "https://x.no").searchParams;
    expect(cookChoices(Object.fromEntries(query))).toEqual(choices);
  });

  it("utelates når oppskriften lages som den er", () => {
    expect(cookHref("frittata", {})).toBe("/oppskrifter/frittata/cook");
  });

  it("lar porsjonene leseren valgte, gå foran kalenderen, men ikke når retten er åpnet derfra", () => {
    const today = { servings: 2, isOpenedFromCalendar: false };
    expect(cookedServings({ servings: 6 }, today, 4)).toBe(6);
    expect(cookedServings({ servings: 6 }, { ...today, isOpenedFromCalendar: true }, 4)).toBe(2);
    expect(cookedServings({}, today, 4)).toBe(2);
    expect(cookedServings({}, { servings: null, isOpenedFromCalendar: true }, 4)).toBe(4);
    expect(cookedServings({ servings: 6 }, null, 4)).toBe(6);
  });

  it("ser bort fra ugyldige valg", () => {
    expect(cookChoices({ porsjoner: "1.5", kcal: "-3", mengder: ["alt", "exact"] })).toEqual({});
    expect(cookChoices({ porsjoner: "1000", kcal: "abc" })).toEqual({});
  });
});
