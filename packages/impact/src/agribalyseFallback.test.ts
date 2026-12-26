import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient } from "@etisk-mat/domain";
import { environmentScoreV1 } from "@etisk-mat/scoring";
import {
  agribalyseFallbackEvidenceByIngredientId,
  agribalyseLookupKey,
  agribalyseProductForLookupKey,
  buildAgribalyseFallbackEvidence,
  buildAgribalyseProductEvidence,
  pipelineEnvironmentEvidenceByIngredientId,
  pooreNemecekEnvironmentEvidenceByIngredientId,
  searchAgribalyseProducts,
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

describe("AGRIBALYSE-rader valgt med kode (#683)", () => {
  // Lest for hånd fra arket «Synthese» i AGRIBALYSE 3.2 (kolonnene klima, økotoksisitet og vann).
  it.each([
    ["agb:11013", "Moutarde", 1.59, 13.7, 0.436],
    ["agb:31008", "Miel", 1.57, 19.8, 1.62],
    ["agb:31034", "Sirop d'érable", 2.3, 12.6, 2.5],
    ["agb:31017", "Sucre roux", 1.04, 350, 6.6],
  ])("%s gir kildens tall for «%s»", (lookupKey, name, climate, ecotox, water) => {
    const product = agribalyseProductForLookupKey(lookupKey);
    expect(product?.product).toBe(name);
    expect(agribalyseLookupKey(product!)).toBe(lookupKey);
    const evidence = buildAgribalyseProductEvidence(product!, {
      ingredientId: "ing-x",
      label: "X",
    });
    const valueOf = (unit: string) => evidence.find((item) => item.valueUnit === unit)?.value;
    expect(valueOf("kg_co2e")).toBeCloseTo(climate, 6);
    expect(valueOf("ctue_ecotox")).toBeCloseTo(ecotox, 6);
    expect(valueOf("l_water_scarcity")).toBeCloseTo(water * 1000, 6);
    expect(evidence.every((item) => item.confidence === 0.5)).toBe(true);
  });

  it("ukjente nøkler og P&N-navn gir ingen rad", () => {
    for (const key of ["agb:", "agb:99999999", "31034", "Milk", "mvt:09.015"]) {
      expect(agribalyseProductForLookupKey(key), key).toBeUndefined();
    }
  });

  it("søket finner raden på engelsk og fransk, med og uten aksenter", () => {
    expect(searchAgribalyseProducts("honey")[0]?.code).toBe("31008");
    expect(searchAgribalyseProducts("mustard")[0]?.code).toBe("11013");
    expect(searchAgribalyseProducts("maple syrup")[0]?.code).toBe("31034");
    expect(searchAgribalyseProducts("sirop erable")[0]?.code).toBe("31034");
    expect(searchAgribalyseProducts("oeuf cru").length).toBeGreaterThan(0);
    expect(searchAgribalyseProducts("finnesikke")).toEqual([]);
    expect(searchAgribalyseProducts(" , ")).toEqual([]);
    expect(searchAgribalyseProducts("raw", 5)).toHaveLength(5);
  });
});
