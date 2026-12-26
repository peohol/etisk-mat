import { describe, expect, it } from "vitest";
import type { PriceObservation } from "@etisk-mat/domain";
import { kassalappPriceSelection } from "./priceList";
import { priceItemsOf, REGISTERED_PRICE_ITEM_FORMS, withItemForms } from "./priceItemForms";

const observation = (overrides: Partial<PriceObservation> = {}): PriceObservation => ({
  ingredientId: "ing-mvt-vannmelon",
  ean: "2000403200005",
  productName: "Vannmelon hel Rød",
  nokPerKg: 24.9,
  nokPerKgLow: 24.9,
  nokPerKgHigh: 34.9,
  currency: "NOK",
  packageWeight: 4000,
  packageUnit: "g",
  weightSource: "field",
  basis: "weight",
  retrievedAt: "2026-12-26T05:29:13.908Z",
  ...overrides,
});

describe("merker for hel eller renset vare (#645)", () => {
  it("hver vare er merket én gang per ingrediens", () => {
    const keys = REGISTERED_PRICE_ITEM_FORMS.map((item) => `${item.ingredientId}|${item.ean}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("eldre rader får merket fra lista når alle varene er av samme type", () => {
    expect(
      withItemForms(observation(), { lookupKey: "2000403200005,2000403100008" }),
    ).toMatchObject({ itemForm: "whole", lowItemForm: "whole", highItemForm: "whole" });
  });

  it("en ukjent vare i et eldre oppslag gjør spennet ukjent, men ikke hovedvaren", () => {
    const marked = withItemForms(observation(), { lookupKey: "2000403200005,7000000000001" });
    expect(marked.itemForm).toBe("whole");
    expect(marked.lowItemForm).toBeUndefined();
    expect(marked.highItemForm).toBeUndefined();
  });

  it("merket på raden og i oppslaget går foran lista", () => {
    expect(
      withItemForms(observation({ lowItemForm: "whole", highItemForm: "edible" }), {
        lookupKey: "2000403200005:renset,2000403100008:hel",
      }),
    ).toMatchObject({ itemForm: "edible", lowItemForm: "whole", highItemForm: "edible" });
  });

  it("samme strekkode er bare merket for ingrediensen den er vurdert for", () => {
    expect(priceItemsOf(observation({ ingredientId: "ing-annen" }))).toEqual([
      { codes: ["2000403200005"] },
    ]);
  });

  it("mais og reker er renset", () => {
    for (const id of ["ing-mvt-mais", "ing-mvt-reker"]) {
      const forms = REGISTERED_PRICE_ITEM_FORMS.filter((item) => item.ingredientId === id);
      expect(forms.length).toBeGreaterThan(0);
      expect(forms.every((item) => item.form === "edible")).toBe(true);
    }
  });

  it("de committede prisene endres ikke, bare merkes", () => {
    for (const row of kassalappPriceSelection) {
      const marked = withItemForms(row);
      expect(marked).toMatchObject(row);
    }
  });
});
