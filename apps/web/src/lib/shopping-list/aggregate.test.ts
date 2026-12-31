import { describe, expect, it } from "vitest";
import type { IngredientCategory } from "@etisk-mat/domain";
import {
  aggregateShoppingList,
  shoppingAmount,
  type ShoppingContribution,
  type ShoppingIngredientMeta,
} from "./aggregate";

const CATEGORY_ORDER: IngredientCategory[] = ["grønnsak", "belgfrukt", "meieri", "annet"];
const CATEGORY_LABELS = {
  grønnsak: "Grønnsak",
  belgfrukt: "Belgfrukt",
  meieri: "Meieri",
  annet: "Annet",
} as Record<IngredientCategory, string>;

const META = new Map<string, ShoppingIngredientMeta>([
  ["ing-gulrot", { name: "Gulrot", category: "grønnsak" }],
  ["ing-linser", { name: "Linser", category: "belgfrukt" }],
  ["ing-loek", { name: "Løk", category: "grønnsak" }],
]);

/** Rettens linje for `grams` av en vare til kr/kg (hovedtall, lav, høy). */
const line = (ingredientId: string, grams: number, perKg: [number, number, number]) => ({
  ingredientId,
  grams,
  priceCentralNok: (grams / 1000) * perKg[0],
  priceLowNok: (grams / 1000) * perKg[1],
  priceHighNok: (grams / 1000) * perKg[2],
});
const carrot = (grams: number) => line("ing-gulrot", grams, [20, 10, 40]);
const onion = (grams: number) => line("ing-loek", grams, [15, 12, 25]);

function build(args: { contributions: ShoppingContribution[]; checked?: string[] }) {
  return aggregateShoppingList({
    contributions: args.contributions,
    metaById: META,
    checkedIngredientIds: new Set(args.checked ?? []),
    categoryOrder: CATEGORY_ORDER,
    categoryLabels: CATEGORY_LABELS,
  });
}

describe("aggregateShoppingList", () => {
  it("summerer overlappende ingrediensmengder på tvers av retter", () => {
    // To retter trenger gulrot: 200 g + 150 g = 350 g.
    const view = build({
      contributions: [carrot(200), carrot(150)],
    });
    const gulrot = view.groups.flatMap((g) => g.items).find((i) => i.ingredientId === "ing-gulrot");
    expect(gulrot?.grams).toBe(350);
    // 0,35 kg × 20 = 7 kr (hovedtall), bånd 0,35 × 10 = 3,5 til 0,35 × 40 = 14.
    expect(gulrot?.priceCentralNok).toBeCloseTo(7);
    expect(gulrot?.priceLowNok).toBeCloseTo(3.5);
    expect(gulrot?.priceHighNok).toBeCloseTo(14);
  });

  it("fjerning av en rett (utelatt bidrag) etterlater bare den resterende fraksjonen", () => {
    // Samme som over, men rett A (200 g) er fjernet → bare 150 g igjen.
    const view = build({ contributions: [carrot(150)] });
    const gulrot = view.groups.flatMap((g) => g.items).find((i) => i.ingredientId === "ing-gulrot");
    expect(gulrot?.grams).toBe(150);
    expect(gulrot?.priceCentralNok).toBeCloseTo(3);
  });

  it("grupperer på kategori i domene-rekkefølge og sorterer alfabetisk innen kategori", () => {
    const view = build({
      contributions: [{ ingredientId: "ing-linser", grams: 100 }, onion(80), carrot(100)],
    });
    expect(view.groups.map((g) => g.category)).toEqual(["grønnsak", "belgfrukt"]);
    // Innen grønnsak: Gulrot før Løk.
    expect(view.groups[0]?.items.map((i) => i.name)).toEqual(["Gulrot", "Løk"]);
  });

  it("summerer et samlet prisanslag og flagger pris-bånd", () => {
    const view = build({
      contributions: [
        carrot(100), // 2 kr (1–4)
        onion(100), // 1,5 kr (1,2–2,5)
      ],
    });
    expect(view.totalCentralNok).toBeCloseTo(3.5);
    expect(view.totalLowNok).toBeCloseTo(2.2);
    expect(view.totalHighNok).toBeCloseTo(6.5);
    expect(view.hasBand).toBe(true);
    expect(view.hasUnpricedItems).toBe(false);
  });

  it("ingrediens uten pris listes opp, men teller ikke i summen (delsum-flagg)", () => {
    const view = build({
      contributions: [
        carrot(100), // 2 kr
        { ingredientId: "ing-ukjent", grams: 100 }, // ingen meta/pris
      ],
    });
    expect(view.itemCount).toBe(2);
    expect(view.hasUnpricedItems).toBe(true);
    expect(view.totalCentralNok).toBeCloseTo(2);
    const ukjent = view.groups.flatMap((g) => g.items).find((i) => i.ingredientId === "ing-ukjent");
    expect(ukjent?.category).toBe("annet");
    expect(ukjent?.priceCentralNok).toBeUndefined();
  });

  it("ingrediens med uspesifisert mengde listes uten mengde og uten pris", () => {
    const view = build({ contributions: [{ ingredientId: "ing-gulrot" }] });
    const gulrot = view.groups.flatMap((g) => g.items).find((i) => i.ingredientId === "ing-gulrot");
    expect(gulrot?.grams).toBeUndefined();
    expect(gulrot?.priceCentralNok).toBeUndefined();
  });

  it("markerer avkryssede ingredienser og teller dem", () => {
    const view = build({
      contributions: [carrot(100), onion(100)],
      checked: ["ing-gulrot"],
    });
    const gulrot = view.groups.flatMap((g) => g.items).find((i) => i.ingredientId === "ing-gulrot");
    expect(gulrot?.checked).toBe(true);
    expect(view.checkedCount).toBe(1);
  });

  it("et beregningsanslag gir pris, men sier ikke hvor mye man skal kjøpe", () => {
    // Fettet maten tar opp i pannen (ADR 0184).
    const { groups, hasUnpricedItems, totalCentralNok } = build({
      contributions: [
        { ...carrot(29), estimate: "calculation" },
        { ...onion(29), estimate: "calculation" },
        onion(100),
      ],
    });
    const [gulrot, lok] = groups[0]!.items;
    expect(shoppingAmount(gulrot!)).toBeNull();
    expect(shoppingAmount(lok!)).toBe("minst 100 g");
    // Alt er priset: 0,029 × 20 + 0,129 × 15 = 2,515 kr.
    expect(hasUnpricedItems).toBe(false);
    expect(totalCentralNok).toBeCloseTo(2.515);
  });

  it("runder opp prisen for det man kjøper, men ikke for et beregningsanslag", () => {
    // 0,1 kg løk til 15 kr/kg blir én pakke på 200 g: 3 kr. Anslaget på 29 g er fortsatt 0,435 kr.
    const pack = { unit: "pose", netGrams: 200, basis: "judged" as const };
    const need = { packs: [pack], shares: [0.5], pieces: null, shortfall: 0.05 };
    const { totalCentralNok } = build({
      contributions: [
        { ...onion(29), estimate: "calculation" },
        { ...onion(100), need },
      ],
    });
    expect(totalCentralNok).toBeCloseTo(3.435);
  });

  it("en anslått porsjon sier omtrent hvor mye man trenger", () => {
    const { groups } = build({ contributions: [{ ...carrot(220), estimate: "portion" }] });
    expect(shoppingAmount(groups[0]!.items[0]!)).toBe("ca. 220 g");
  });

  it("sier «minst» når en av rettene ikke oppgir mengden, og fører summen som en delsum", () => {
    const { groups, hasUnpricedItems } = build({
      contributions: [carrot(200), { ingredientId: "ing-gulrot" }, onion(50), onion(100)],
    });
    expect(groups[0]!.items.map(shoppingAmount)).toEqual(["minst 200 g", "150 g"]);
    expect(hasUnpricedItems).toBe(true);
    const unknown = build({ contributions: [{ ingredientId: "ing-gulrot" }] });
    expect(shoppingAmount(unknown.groups[0]!.items[0]!)).toBeNull();
  });

  it("navngir varene der prisen ikke kunne rettes for skall o.l. (#645)", () => {
    const view = build({
      contributions: [carrot(100), { ...onion(100), priceUncorrected: true }, onion(50)],
    });
    expect(view.uncorrectedPriceItems).toEqual(["Løk"]);
  });

  it("navngir varene med anslått pris, med datoen for den eldste butikkprisen", () => {
    const view = build({
      contributions: [
        carrot(100),
        { ...onion(100), priceEstimatedFrom: "2026-08-19T07:00:00.000Z" },
        { ...onion(50), priceEstimatedFrom: "2026-05-01T07:00:00.000Z" },
        onion(50),
      ],
    });
    expect(view.estimatedPriceItems).toEqual(["Løk"]);
    const onions = view.groups.flatMap((g) => g.items).find((item) => item.name === "Løk");
    expect(onions?.priceEstimatedFrom).toBe("2026-05-01T07:00:00.000Z");
  });
});
