import { describe, expect, it } from "vitest";
import { EvidenceItem, type Ingredient, type Recipe } from "@etisk-mat/domain";
import { estimateRecipePricePerServing } from "@etisk-mat/scoring";
import {
  KassalappPriceSelection,
  kassalappPriceSelection,
  kassalappPriceEvidenceByIngredientId,
  buildKassalappPriceEvidenceMap,
  type KassalappPriceSelectionRow,
} from "./priceList";
import { KASSALAPP_SOURCE_RECORD_ID } from "./evidence";

describe("kassalapp prisliste-snapshot", () => {
  it("er et gyldig, ikke-tomt snapshot (skjemaet håndheves)", () => {
    expect(() => KassalappPriceSelection.parse(kassalappPriceSelection)).not.toThrow();
    expect(kassalappPriceSelection.length).toBeGreaterThan(0);
  });

  it("har unike ingrediens-id-er og positive NOK/kg-priser", () => {
    const ids = kassalappPriceSelection.map((row) => row.ingredientId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const row of kassalappPriceSelection) {
      expect(row.nokPerKg).toBeGreaterThan(0);
      expect(row.currency).toBe("NOK");
    }
  });

  it("inneholder ingen denylistede ingredienser (vann o.l., ADR 0139)", () => {
    expect(kassalappPriceEvidenceByIngredientId.has("ing-mvt-vann")).toBe(false);
    expect(kassalappPriceSelection.some((row) => row.ingredientId === "ing-mvt-vann")).toBe(false);
  });

  it("filtrerer bort en stray denylistet rad fra prisbeviset (defensiv vakt, ADR 0139)", () => {
    const strayWater: KassalappPriceSelectionRow = {
      ingredientId: "ing-mvt-vann",
      productName: "Vann u/Kullsyre 1,5l",
      nokPerKg: 7.93,
      currency: "NOK",
      packageWeight: 1500,
      packageUnit: "ml",
      weightSource: "field",
      basis: "volume",
      retrievedAt: "2026-06-30T00:00:00.000Z",
    };
    const flour: KassalappPriceSelectionRow = {
      ingredientId: "ing-mvt-hvetemel",
      productName: "Hvetemel 1kg",
      nokPerKg: 25,
      currency: "NOK",
      packageWeight: 1000,
      packageUnit: "g",
      weightSource: "field",
      basis: "weight",
      retrievedAt: "2026-06-30T00:00:00.000Z",
    };
    const map = buildKassalappPriceEvidenceMap([strayWater, flour]);
    expect(map.has("ing-mvt-vann")).toBe(false);
    expect(map.has("ing-mvt-hvetemel")).toBe(true);
  });

  it("bygger gyldige price-EvidenceItems (nok, per_kg, Kassalapp-kilde)", () => {
    for (const [ingredientId, evidence] of kassalappPriceEvidenceByIngredientId) {
      expect(evidence).toHaveLength(1);
      const ev = evidence[0]!;
      expect(() => EvidenceItem.parse(ev)).not.toThrow();
      expect(ev.dimension).toBe("price");
      expect(ev.valueUnit).toBe("nok");
      expect(ev.valueBasis).toBe("per_kg");
      expect(ev.subjectType).toBe("ingredient");
      expect(ev.subjectId).toBe(ingredientId);
      expect(ev.source.sourceRecordId).toBe(KASSALAPP_SOURCE_RECORD_ID);
    }
  });

  it("mates inn i estimateRecipePricePerServing og gir et positivt kr/porsjon-estimat", () => {
    // Liten syntetisk rett med to ingredienser fra snapshotet.
    const a = kassalappPriceSelection[0]!;
    const b = kassalappPriceSelection[1]!;
    const recipe = {
      id: "recipe-test",
      title: "Test",
      slug: "test",
      servings: 4,
      ingredients: [
        {
          ingredientId: a.ingredientId,
          canonicalQuantity: 200,
          canonicalUnit: "g",
          optional: false,
        },
        {
          ingredientId: b.ingredientId,
          canonicalQuantity: 100,
          canonicalUnit: "g",
          optional: false,
        },
      ],
    } as unknown as Recipe;
    const ingredientsById = new Map<string, Ingredient>([
      [a.ingredientId, { id: a.ingredientId } as Ingredient],
      [b.ingredientId, { id: b.ingredientId } as Ingredient],
    ]);
    const result = estimateRecipePricePerServing({
      soldFractionByFoodId: new Map(),
      recipe,
      ingredientsById,
      evidenceByIngredientId: kassalappPriceEvidenceByIngredientId,
    });
    expect(result.price).toBeDefined();
    expect(result.price?.nokPerServing).toBeGreaterThan(0);
  });
});
