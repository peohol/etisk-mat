import { describe, expect, it } from "vitest";
import type { IngredientPriceSnapshot } from "@etisk-mat/domain";
import { activePrices, needsDatabaseCategories } from "./active-prices";

const row = (ingredientId: string): IngredientPriceSnapshot => ({
  ingredientId,
  ean: "7038010000737",
  productName: "Vare",
  store: "Meny",
  nokPerKg: 100,
  currency: "NOK",
  sourcePrice: 100,
  packageWeight: 1,
  packageUnit: "kg",
  weightSource: "field",
  basis: "weight",
  url: null,
  sourcePriceDate: "2026-08-19T07:00:00.000Z",
  retrievedAt: "2026-12-26T08:00:00.000Z",
  sourceRecordId: "src-kassalapp",
  origin: "agent",
  lookupKey: "7038010000737:renset",
  rationale: "Vanlig vare.",
  createdBy: "test",
  id: "00000000-0000-4000-8000-000000000001",
  createdAt: "2026-12-26T08:00:00.000Z",
  retractedAt: null,
  retractedReason: null,
});

describe("prisindeksen for en ingrediens som bare finnes i databasen", () => {
  const onlyInDatabase = "3f2a9c1e-0000-4000-8000-000000000000";
  const groupOf = (databaseIngredients?: { id: string; category: "kjøtt" }[]) => {
    const adjustment = activePrices([row(onlyInDatabase)], {
      now: new Date("2026-12-26T12:00:00.000Z"),
      databaseIngredients,
    }).adjustmentByIngredientId.get(onlyInDatabase);
    return adjustment?.kind === "adjusted" ? adjustment.groupCode : undefined;
  };

  it("følger kategorien fra databasen, ellers alle matvarer", () => {
    expect(groupOf([{ id: onlyInDatabase, category: "kjøtt" }])).toBe("01.1.2");
    expect(groupOf()).toBe("01.1");
  });

  it("databasen leses bare når en slik ingrediens har pris", () => {
    expect(needsDatabaseCategories([row("ing-mvt-tomat")])).toBe(false);
    expect(needsDatabaseCategories([row(onlyInDatabase)])).toBe(true);
  });
});
