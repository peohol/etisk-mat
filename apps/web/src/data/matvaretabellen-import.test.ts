import { describe, expect, it } from "vitest";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import {
  environmentGate,
  havregrynDemo,
  importSummary,
  ingredientReviews,
  nutritionGate,
  provenanceRunView,
} from "./matvaretabellen-import";

/**
 * Domeneenhetene testimporten skal dekke per ingrediens. Totalt sukker (`Mono+Di`) mappes nå til
 * både `g_total_sugar` (kanonisk, ADR 0100) og `g_sugar` (legacy-alias), så settet er ti enheter.
 */
const EXPECTED_UNITS = [
  "kcal",
  "kJ",
  "g_protein",
  "g_fat",
  "g_carbohydrate",
  "g_fiber",
  "g_total_sugar",
  "g_sugar",
  "g_saturated_fat",
  "g_salt",
].sort();

describe("Matvaretabellen-testimport (admin-review-data)", () => {
  it("har de importerte ingrediensene", () => {
    // Avledet fra importen, så korpus-vekst (datainnhentingsagenten, ADR 0073) ikke bryter testen.
    const expectedCount = matvaretabellenImport.ingredients.length;
    expect(importSummary.ingredientCount).toBe(expectedCount);
    expect(ingredientReviews).toHaveLength(expectedCount);
  });

  it("alle importerte ingredienser er needs_review, ikke published, ikke eksempeldata", () => {
    for (const ingredient of ingredientReviews) {
      expect(ingredient.status).toBe("needs_review");
      expect(ingredient.status).not.toBe("published");
      expect(ingredient.isExampleData).toBe(false);
    }
  });

  it("hver ingrediens har EvidenceItem for næringsenhetene (inkl. totalt + legacy sukker)", () => {
    for (const ingredient of ingredientReviews) {
      expect(ingredient.nutrients).toHaveLength(EXPECTED_UNITS.length);
      const units = ingredient.nutrients.map((n) => n.valueUnit).sort();
      expect(units).toEqual(EXPECTED_UNITS);
      for (const nutrient of ingredient.nutrients) {
        expect(nutrient.evidenceId).toBeDefined();
        expect(typeof nutrient.valuePer100g).toBe("number");
      }
    }
  });

  it("AttributeProvenance finnes for hvert EvidenceItem", () => {
    // Visningslaget: hver næringsrad er dekket.
    for (const ingredient of ingredientReviews) {
      for (const nutrient of ingredient.nutrients) {
        expect(nutrient.hasAttributeProvenance).toBe(true);
      }
    }
    // Datalaget: én AttributeProvenance per EvidenceItem, og hver peker på et reelt bevis.
    const evidenceIds = new Set(matvaretabellenImport.evidence.map((e) => e.id));
    expect(matvaretabellenImport.attributeProvenance).toHaveLength(
      matvaretabellenImport.evidence.length,
    );
    for (const attr of matvaretabellenImport.attributeProvenance) {
      for (const id of attr.evidenceIds) {
        expect(evidenceIds.has(id)).toBe(true);
      }
    }
  });

  it("kildegaten passerer for nutrition, men ikke for environment", () => {
    expect(nutritionGate.publishable).toBe(true);
    expect(nutritionGate.approvedCount).toBe(matvaretabellenImport.evidence.length);
    expect(nutritionGate.total).toBe(matvaretabellenImport.evidence.length);

    expect(environmentGate.publishable).toBe(false);
    expect(environmentGate.approvedCount).toBe(0);
    expect(environmentGate.perEvidence.every((e) => e.reason === "dimension_not_allowed")).toBe(
      true,
    );
  });

  it("havregryn-demoen gir forventede per-porsjon-verdier (= per 100 g ved 100 g / 1 porsjon)", () => {
    expect(havregrynDemo).toBeDefined();
    if (havregrynDemo === undefined) return;
    expect(havregrynDemo.complete).toBe(true);

    const byUnit = new Map(havregrynDemo.rows.map((r) => [r.valueUnit, r] as const));
    const expected: Record<string, number> = {
      kcal: 369,
      kJ: 1553.0725,
      g_protein: 14.1,
      g_fat: 6.7,
      g_carbohydrate: 57.2,
      g_fiber: 12,
      g_sugar: 1,
      g_saturated_fat: 1,
      g_salt: 0,
    };
    for (const [unit, value] of Object.entries(expected)) {
      const row = byUnit.get(unit as (typeof havregrynDemo.rows)[number]["valueUnit"]);
      expect(row?.per100g).toBeCloseTo(value, 4);
      // Per porsjon (100 g, 1 porsjon) skal tilsvare per 100 g.
      expect(row?.perServing).toBeCloseTo(value, 4);
    }
  });

  it("bygger en source_import ProvenanceRun for sporing med deterministisk outputHash", () => {
    expect(provenanceRunView.runType).toBe("source_import");
    expect(provenanceRunView.status).toBe("succeeded");
    expect(provenanceRunView.createdBy).toBe("system");
    expect(provenanceRunView.outputHash).toMatch(/^sha256:[0-9a-f]{64}$/);
  });
});
