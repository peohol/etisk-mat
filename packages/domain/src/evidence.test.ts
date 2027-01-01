import { describe, expect, it } from "vitest";
import { EvidenceItem } from "./evidence";

const base = {
  id: "ev-1",
  claim: "Eksempelpåstand for test.",
  source: {
    id: "src-1",
    sourceType: "manual_entry",
    title: "Testkilde",
    retrievedAt: "2026-06-07T00:00:00.000Z",
  },
  confidence: 0.5,
  retrievedAt: "2026-06-07T00:00:00.000Z",
};

describe("EvidenceItem", () => {
  it("godtar tallbevis med kontrollert valueUnit og valueBasis", () => {
    const evidence = EvidenceItem.parse({
      ...base,
      dimension: "environment",
      value: 2.1,
      valueUnit: "kg_co2e",
      valueBasis: "per_kg",
    });
    expect(evidence.valueUnit).toBe("kg_co2e");
    expect(evidence.valueBasis).toBe("per_kg");
  });

  it("avviser tallbevis uten valueUnit", () => {
    expect(() => EvidenceItem.parse({ ...base, value: 2.1, valueBasis: "per_kg" })).toThrow();
  });

  it("avviser tallbevis uten valueBasis", () => {
    expect(() => EvidenceItem.parse({ ...base, value: 2.1, valueUnit: "kg_co2e" })).toThrow();
  });

  it("avviser fritekst-enhet som ikke er i vokabularet", () => {
    expect(() =>
      EvidenceItem.parse({ ...base, value: 2.1, valueUnit: "kg CO2e", valueBasis: "per_kg" }),
    ).toThrow();
  });

  it("godtar g_sugar og g_saturated_fat (per 100 g)", () => {
    for (const valueUnit of ["g_sugar", "g_saturated_fat"]) {
      const evidence = EvidenceItem.parse({
        ...base,
        dimension: "health",
        value: 3.2,
        valueUnit,
        valueBasis: "per_100g",
      });
      expect(evidence.valueUnit).toBe(valueUnit);
    }
  });

  it("godtar de strukturerte sukker-enhetene g_total_sugar og g_added_sugar (per 100 g)", () => {
    for (const valueUnit of ["g_total_sugar", "g_added_sugar"]) {
      const evidence = EvidenceItem.parse({
        ...base,
        dimension: "health",
        value: 4.5,
        valueUnit,
        valueBasis: "per_100g",
      });
      expect(evidence.valueUnit).toBe(valueUnit);
    }
  });

  it("godtar mikronæringsenhetene (mg/µg) for en strukturert mikronæringsmodell (ADR 0100)", () => {
    const microUnits = [
      "mg_iron",
      "mg_zinc",
      "mg_calcium",
      "mg_magnesium",
      "mg_potassium",
      "µg_folate",
      "µg_b12",
      "µg_vitamin_d",
      "mg_vitamin_c",
      "mg_vitamin_e",
      "µg_vitamin_a_rae",
      "µg_vitamin_a_re",
      "µg_iodine",
      "µg_selenium",
    ];
    for (const valueUnit of microUnits) {
      const evidence = EvidenceItem.parse({
        ...base,
        dimension: "health",
        value: 1.2,
        valueUnit,
        valueBasis: "per_100g",
      });
      expect(evidence.valueUnit).toBe(valueUnit);
    }
  });

  it("tillater rent beskrivende bevis uten value", () => {
    const evidence = EvidenceItem.parse({ ...base, claim: "Produseres i Norge." });
    expect(evidence.value).toBeUndefined();
    expect(evidence.valueUnit).toBeUndefined();
    expect(evidence.valueBasis).toBeUndefined();
  });

  it("tillater valueUnitText som tillegg for spesialtilfeller", () => {
    const evidence = EvidenceItem.parse({
      ...base,
      value: 1,
      valueUnit: "unknown",
      valueUnitText: "porsjoner",
      valueBasis: "absolute",
    });
    expect(evidence.valueUnitText).toBe("porsjoner");
  });

  it("godtar et «typisk spenn» (valueLow/valueHigh) rundt hovedtallet", () => {
    const evidence = EvidenceItem.parse({
      ...base,
      dimension: "price",
      value: 21.9,
      valueLow: 21.9,
      valueHigh: 30,
      valueSampleSize: 4,
      valueUnit: "nok",
      valueBasis: "per_kg",
    });
    expect(evidence.valueLow).toBe(21.9);
    expect(evidence.valueHigh).toBe(30);
    expect(evidence.valueSampleSize).toBe(4);
  });

  it("avviser et spenn uten hovedverdi (value)", () => {
    expect(() => EvidenceItem.parse({ ...base, valueLow: 10, valueHigh: 20 })).toThrow();
  });

  it("avviser valueLow > valueHigh", () => {
    expect(() =>
      EvidenceItem.parse({
        ...base,
        dimension: "price",
        value: 15,
        valueLow: 20,
        valueHigh: 10,
        valueUnit: "nok",
        valueBasis: "per_kg",
      }),
    ).toThrow();
  });

  it("avviser value utenfor spennet [valueLow, valueHigh]", () => {
    expect(() =>
      EvidenceItem.parse({
        ...base,
        dimension: "price",
        value: 40,
        valueLow: 10,
        valueHigh: 30,
        valueUnit: "nok",
        valueBasis: "per_kg",
      }),
    ).toThrow();
  });
});
