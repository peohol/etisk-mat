import { describe, expect, it } from "vitest";
import type { IngredientPriceSnapshot } from "@etisk-mat/domain";
import { kassalappPriceSelection } from "@etisk-mat/public-data";
import { expandPriceSnapshots, SEED_PRICE_EXPANSION } from "./ingredient-price-expansion";
import { ingredientPriceView } from "./ingredient-price";

const seeded = kassalappPriceSelection[0]!;

function snapshot(extra: Partial<IngredientPriceSnapshot>): IngredientPriceSnapshot {
  return {
    ingredientId: "ing-mvt-bulgur",
    ean: "7038010000737",
    productName: "Bulgur 1kg",
    store: "Meny",
    nokPerKg: 40,
    currency: "NOK",
    sourcePrice: 40,
    packageWeight: 1,
    packageUnit: "kg",
    weightSource: "field",
    basis: "weight",
    url: null,
    retrievedAt: "2026-12-09T03:00:00.000Z",
    sourceRecordId: "src-kassalapp",
    origin: "agent",
    lookupKey: "7038010000737",
    rationale: "Vanlig hverdagsbulgur.",
    createdBy: "tråd A",
    id: "00000000-0000-4000-8000-000000000001",
    createdAt: "2026-12-09T03:00:00.000Z",
    retractedAt: null,
    retractedReason: null,
    ...extra,
  };
}

describe("prisgrunnlag: database foran committet snapshot", () => {
  it("uten DB-rader brukes det committede snapshotet", () => {
    expect(expandPriceSnapshots([])).toBe(SEED_PRICE_EXPANSION);
    expect(ingredientPriceView(seeded.ingredientId)?.nokPerKg).toBe(seeded.nokPerKg);
  });

  it("en ny DB-versjon fyller et hull og gir prisbevis for skåringen", () => {
    const prices = expandPriceSnapshots([snapshot({})]);
    expect(ingredientPriceView("ing-mvt-bulgur", [], prices)?.nokPerKg).toBe(40);
    const evidence = prices.evidenceByIngredientId.get("ing-mvt-bulgur") ?? [];
    expect(evidence).toHaveLength(1);
    expect(evidence[0]).toMatchObject({ dimension: "price", value: 40, valueBasis: "per_kg" });
    expect(prices.signature).not.toBe("seed");
  });

  it("DB-versjonen vinner over snapshotet for samme ingrediens", () => {
    const prices = expandPriceSnapshots([
      snapshot({ ingredientId: seeded.ingredientId, nokPerKg: 999 }),
    ]);
    expect(ingredientPriceView(seeded.ingredientId, [], prices)?.nokPerKg).toBe(999);
  });

  it("tilbaketrukne rader og vann teller ikke", () => {
    expect(
      expandPriceSnapshots([
        snapshot({ retractedAt: "2026-12-09T04:00:00.000Z", retractedReason: "Underkjent." }),
      ]),
    ).toBe(SEED_PRICE_EXPANSION);
    const water = expandPriceSnapshots([snapshot({ ingredientId: "ing-mvt-vann" })]);
    expect(water.observationByIngredientId.has("ing-mvt-vann")).toBe(false);
  });
});
