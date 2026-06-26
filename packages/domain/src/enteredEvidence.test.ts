import { describe, expect, it } from "vitest";
import { EvidenceItem } from "./evidence";
import {
  buildEnteredEvidence,
  crossCheckEnteredNumber,
  dimensionForValueUnit,
} from "./enteredEvidence";

const NOW = "2026-06-26T12:00:00.000Z";

describe("dimensionForValueUnit", () => {
  it("mapper enheter til riktig skåringsdimensjon", () => {
    expect(dimensionForValueUnit("nok")).toBe("price");
    expect(dimensionForValueUnit("kcal")).toBe("health");
    expect(dimensionForValueUnit("g_fiber")).toBe("health");
    expect(dimensionForValueUnit("mg_iron")).toBe("health");
    expect(dimensionForValueUnit("kg_co2e")).toBe("environment");
    expect(dimensionForValueUnit("l_water_scarcity")).toBe("environment");
    expect(dimensionForValueUnit("wq_slaughter")).toBe("welfare");
  });

  it("gir undefined for enheter uten skåringsdimensjon", () => {
    expect(dimensionForValueUnit("g_per_ml")).toBeUndefined();
    expect(dimensionForValueUnit("unknown")).toBeUndefined();
    expect(dimensionForValueUnit("g")).toBeUndefined();
  });
});

describe("crossCheckEnteredNumber", () => {
  it("matcher når tallet finnes i teksten (norsk komma eller punktum)", () => {
    expect(crossCheckEnteredNumber("Klimaavtrykk 2,5 kg CO2e per kg", 2.5).matched).toBe(true);
    expect(crossCheckEnteredNumber("2.5 kg CO2e/kg", 2.5).matched).toBe(true);
    expect(crossCheckEnteredNumber("Pris: 89 kr/kg", 89).matched).toBe(true);
    expect(crossCheckEnteredNumber("noe tekst 2,50 mer", 2.5).matched).toBe(true);
  });

  it("matcher IKKE når tallet ikke finnes (typo/feilavlesning, f.eks. 10x)", () => {
    expect(crossCheckEnteredNumber("Klimaavtrykk 2,5 kg CO2e per kg", 25).matched).toBe(false);
    expect(crossCheckEnteredNumber("ingen tall her", 2.5).matched).toBe(false);
    expect(crossCheckEnteredNumber("89 kr", 8.9).matched).toBe(false);
  });

  it("tolker tvetydig tusenskille begge veier (2,500 = 2500 ELLER 2,5)", () => {
    expect(crossCheckEnteredNumber("utslipp 2,500 g", 2500).matched).toBe(true);
    expect(crossCheckEnteredNumber("utslipp 2,500 g", 2.5).matched).toBe(true);
  });
});

describe("buildEnteredEvidence", () => {
  const base = {
    ingredientId: "ing-storfe",
    value: 2.5,
    valueUnit: "kg_co2e" as const,
    valueBasis: "per_kg" as const,
    freeText: "Klimaavtrykk 2,5 kg CO2e per kg (kilde X).",
    sourceTitle: "Kilde X",
  };

  it("bygger et gyldig, kildebelagt EvidenceItem med utledet dimensjon og deterministisk id", () => {
    const ev = buildEnteredEvidence(base, { now: NOW, crossCheckMatched: true });
    expect(() => EvidenceItem.parse(ev)).not.toThrow();
    expect(ev.id).toBe("ev-admin-ing-storfe-kg_co2e-per_kg");
    expect(ev.subjectType).toBe("ingredient");
    expect(ev.subjectId).toBe("ing-storfe");
    expect(ev.dimension).toBe("environment");
    expect(ev.value).toBe(2.5);
    expect(ev.valueUnit).toBe("kg_co2e");
    expect(ev.valueBasis).toBe("per_kg");
    expect(ev.source.sourceType).toBe("manual_entry");
    expect(ev.source.title).toBe("Kilde X");
    expect(ev.confidence).toBe(0.5);
    expect(ev.notes).toContain("gjenfunnet");
  });

  it("setter en tydelig ADVARSEL i notes når kryssjekken ikke matchet", () => {
    const ev = buildEnteredEvidence(base, { now: NOW, crossCheckMatched: false });
    expect(ev.notes).toContain("ADVARSEL");
    expect(ev.notes).toContain("kontroller");
  });

  it("tar med http(s)-URL og egendefinert claim/confidence", () => {
    const ev = buildEnteredEvidence(
      { ...base, sourceUrl: "https://eksempel.no/kilde", claim: "Egen claim.", confidence: 0.8 },
      { now: NOW, crossCheckMatched: true },
    );
    expect(ev.source.url).toBe("https://eksempel.no/kilde");
    expect(ev.claim).toBe("Egen claim.");
    expect(ev.confidence).toBe(0.8);
  });

  it("kaster når enheten ikke har en skåringsdimensjon", () => {
    expect(() =>
      buildEnteredEvidence(
        { ...base, valueUnit: "g_per_ml", valueBasis: "absolute" },
        { now: NOW, crossCheckMatched: true },
      ),
    ).toThrow();
  });
});
