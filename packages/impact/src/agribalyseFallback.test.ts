import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient } from "@etisk-mat/domain";
import { environmentScoreV1 } from "@etisk-mat/scoring";
import {
  agribalyseFallbackEvidenceByIngredientId,
  buildAgribalyseFallbackEvidence,
  pipelineEnvironmentEvidenceByIngredientId,
  pooreNemecekEnvironmentEvidenceByIngredientId,
} from "./index";

const FALLBACK_UNITS = ["ctue_ecotox", "kg_co2e", "l_water_scarcity"].sort();

describe("AGRIBALYSE sekundærkilde-fallback for miljø (ADR 0107)", () => {
  it("gir tre gyldige per-kg-bevis (klima/vann/økotoks) per fallback-ingrediens", () => {
    expect(agribalyseFallbackEvidenceByIngredientId.size).toBeGreaterThanOrEqual(12);
    for (const [id, evidence] of agribalyseFallbackEvidenceByIngredientId) {
      expect(evidence).toHaveLength(3);
      for (const ev of evidence) {
        expect(() => EvidenceItem.parse(ev)).not.toThrow();
        expect(ev.subjectId).toBe(id);
        expect(ev.dimension).toBe("environment");
        expect(ev.valueBasis).toBe("per_kg");
        expect(ev.source.sourceRecordId).toBe("src-agribalyse");
        expect(ev.confidence).toBeGreaterThan(0);
        expect(ev.confidence).toBeLessThan(0.8); // lavere enn P&N (sekundærkilde)
      }
      expect(evidence.map((e) => e.valueUnit).sort()).toEqual(FALLBACK_UNITS);
    }
  });

  it("konverterer AWARE-vann fra m³ til liter (×1000) for l_water_scarcity", () => {
    // «Avocat, pulpe, cru» = 23.7 m³ depriv./kg → 23700 L-ekv/kg.
    const avokado = agribalyseFallbackEvidenceByIngredientId.get("ing-mvt-avokado") ?? [];
    const water = avokado.find((e) => e.valueUnit === "l_water_scarcity");
    expect(water?.value).toBeCloseTo(23700, 0);
    const climate = avokado.find((e) => e.valueUnit === "kg_co2e");
    expect(climate?.value).toBeCloseTo(1.55, 5);
  });

  it("er matet inn i pipelinens miljøbevis (ing-mvt-avokado m.fl.)", () => {
    for (const id of ["ing-mvt-avokado", "ing-mvt-oliven", "ing-mvt-paprika"]) {
      const units = new Set(
        (pipelineEnvironmentEvidenceByIngredientId.get(id) ?? []).map((e) => e.valueUnit),
      );
      expect(units.has("kg_co2e")).toBe(true);
    }
  });

  it("er KUN fallback: ingen overlapp med Poore & Nemecek-mappede ingredienser", () => {
    for (const id of agribalyseFallbackEvidenceByIngredientId.keys()) {
      expect(pooreNemecekEnvironmentEvidenceByIngredientId.has(id)).toBe(false);
    }
  });

  it("gir avokado en REELL miljøskår (ikke gulv) fra fallback-bevisene", () => {
    const avokado = Ingredient.parse({
      id: "ing-mvt-avokado",
      canonicalName: "Avokado",
      slug: "avokado",
      category: "frukt",
      isExampleData: false,
      createdAt: "2026-06-10T00:00:00.000Z",
      updatedAt: "2026-06-10T00:00:00.000Z",
    });
    const evidence = pipelineEnvironmentEvidenceByIngredientId.get("ing-mvt-avokado") ?? [];
    const score = environmentScoreV1(
      { ingredient: avokado, evidence: [...evidence] },
      { computedAt: "2026-06-10T00:00:00.000Z" },
    );
    expect(score.value).toBeGreaterThan(1); // ikke gulvet
    expect(score.confidence).toBeGreaterThan(0);
    expect(score.explanation.evidenceIds.length).toBeGreaterThan(0);
  });

  it("buildAgribalyseFallbackEvidence kaster på ukjent produkt", () => {
    expect(() =>
      buildAgribalyseFallbackEvidence({
        ingredientId: "ing-x",
        product: "Ukjent vare",
        label: "X",
      }),
    ).toThrow(/Ukjent AGRIBALYSE-fallback-produkt/);
  });
});
