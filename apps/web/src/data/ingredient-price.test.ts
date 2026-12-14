import { describe, expect, it } from "vitest";
import type { EvidenceItem } from "@etisk-mat/domain";
import { kassalappPriceSelection } from "@etisk-mat/public-data";
import { scoredDbAdminEvidenceByIngredientId } from "./admin-evidence-expansion";
import { ingredientPriceView, priceViewFromEvidence } from "./ingredient-price";

/** Et minimalt admin-innlagt prisbevis (enter_data) for én ingrediens. */
function priceEvidence(overrides: Partial<EvidenceItem> = {}): EvidenceItem {
  return {
    id: "ev-price-1",
    subjectType: "ingredient",
    subjectId: "ing-test",
    dimension: "price",
    value: 50,
    valueUnit: "nok",
    valueBasis: "per_kg",
    confidence: 0.6,
    source: {
      id: "src-admin-1",
      sourceType: "manual_entry",
      title: "Admin-bekreftet pris",
      retrievedAt: "2026-06-28T00:00:00.000Z",
    },
    ...overrides,
  } as EvidenceItem;
}

describe("ingredientPriceView", () => {
  it("returnerer pris for en ingrediens som finnes i snapshotet", () => {
    const first = kassalappPriceSelection[0]!;
    const view = ingredientPriceView(first.ingredientId);
    expect(view).not.toBeNull();
    expect(view?.nokPerKg).toBe(first.nokPerKg);
    expect(view?.retrievedAt).toBe(first.retrievedAt);
  });

  it("har konsistent bånd (low ≤ hovedtall ≤ high) der bånd finnes", () => {
    for (const row of kassalappPriceSelection) {
      const view = ingredientPriceView(row.ingredientId)!;
      if (view.nokPerKgLow != null && view.nokPerKgHigh != null) {
        expect(view.nokPerKgLow).toBeLessThanOrEqual(view.nokPerKg);
        expect(view.nokPerKgHigh).toBeGreaterThanOrEqual(view.nokPerKg);
      }
    }
  });

  it("returnerer null for en ukjent ingrediens", () => {
    expect(ingredientPriceView("ing-finnes-ikke")).toBeNull();
  });

  it("lar en eldre redaktørpris i databasen ikke skjule prishullet skåringen har (#628)", () => {
    // Yoghurt hadde 49,8 kr/kg i ingredient_admin_evidence. Skåringen bruker ikke slike priser, så
    // ingredienssiden og hull-oversikten skal heller ikke vise pris – ellers kan hullet ikke fylles.
    const climate = priceEvidence({
      id: "ev-climate",
      dimension: "environment",
      valueUnit: "kg_co2e",
    });
    const db = scoredDbAdminEvidenceByIngredientId([
      priceEvidence({ subjectId: "ing-test", value: 49.8 }),
      { ...climate, subjectId: "ing-test" } as EvidenceItem,
    ]);
    expect(db.get("ing-test")?.map((e) => e.dimension)).toEqual(["environment"]);
    expect(ingredientPriceView("ing-test", db.get("ing-test") ?? [])).toBeNull();
  });
});

describe("priceViewFromEvidence", () => {
  it("utleder kr/kg fra et per_kg-prisbevis og bevarer kilden", () => {
    const view = priceViewFromEvidence([priceEvidence({ value: 50, valueBasis: "per_kg" })]);
    expect(view?.nokPerKg).toBe(50);
    expect(view?.source?.id).toBe("src-admin-1");
    expect(view?.source?.title).toBe("Admin-bekreftet pris");
    expect(view?.retrievedAt).toBe("2026-06-28T00:00:00.000Z");
  });

  it("konverterer per_100g til kr/kg (×10)", () => {
    const view = priceViewFromEvidence([priceEvidence({ value: 5, valueBasis: "per_100g" })]);
    expect(view?.nokPerKg).toBe(50);
  });

  it("viser «typisk spenn» når prisbeviset bærer valueLow/valueHigh (kr/kg, ADR 0080)", () => {
    const view = priceViewFromEvidence([
      priceEvidence({ value: 21.9, valueLow: 21.9, valueHigh: 30, valueSampleSize: 4 }),
    ]);
    expect(view?.nokPerKg).toBe(21.9);
    expect(view?.nokPerKgLow).toBe(21.9);
    expect(view?.nokPerKgHigh).toBe(30);
    expect(view?.bandSampleSize).toBe(4);
  });

  it("konverterer også båndet fra per_100g til kr/kg (×10)", () => {
    const view = priceViewFromEvidence([
      priceEvidence({ value: 2.19, valueLow: 2.19, valueHigh: 3, valueBasis: "per_100g" }),
    ]);
    expect(view?.nokPerKg).toBe(21.9);
    expect(view?.nokPerKgLow).toBeCloseTo(21.9, 5);
    expect(view?.nokPerKgHigh).toBe(30);
  });

  it("hopper over bevis som ikke er ingrediens-pris i NOK", () => {
    expect(priceViewFromEvidence([priceEvidence({ dimension: "health" })])).toBeNull();
    expect(priceViewFromEvidence([priceEvidence({ valueUnit: "g" })])).toBeNull();
    expect(priceViewFromEvidence([priceEvidence({ value: undefined })])).toBeNull();
    expect(priceViewFromEvidence([])).toBeNull();
  });
});
