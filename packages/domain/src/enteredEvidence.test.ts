import { describe, expect, it } from "vitest";
import { EvidenceItem, EvidenceValueUnit } from "./evidence";
import {
  allowedBasesForValueUnit,
  buildBorrowedNutritionEvidence,
  proxyNutritionConfidence,
  buildEnteredEvidence,
  crossCheckEnteredNumber,
  dimensionForValueUnit,
  valueBasesForDimension,
  valueUnitsForDimension,
} from "./enteredEvidence";

/** Enheter UTEN en skåringsdimensjon (forventet undefined / tom basis-liste). */
const NON_DIMENSION_UNITS = new Set([
  "g",
  "mg",
  "µg",
  "g_per_ml",
  // Regnes av koden fra kildetall (#756), så den kan ikke legges inn som et bevis.
  "animal_calorie_share",
  "unknown",
]);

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

  it("dekker HELE EvidenceValueUnit-enumet (mot drift): hver enhet har dimensjon ⟺ ikke i unntakssettet, og dimensjonerte enheter har minst ett skårbart grunnlag", () => {
    for (const unit of EvidenceValueUnit.options) {
      const dimension = dimensionForValueUnit(unit);
      const bases = allowedBasesForValueUnit(unit);
      if (NON_DIMENSION_UNITS.has(unit)) {
        expect(dimension, unit).toBeUndefined();
        expect(bases, unit).toEqual([]);
      } else {
        expect(dimension, unit).toBeDefined();
        expect(bases.length, unit).toBeGreaterThan(0);
      }
    }
  });
});

describe("valueUnitsForDimension / valueBasesForDimension (UI-valg)", () => {
  it("gir enhetene og de skårbare grunnlagene per dimensjon", () => {
    expect(valueUnitsForDimension("price")).toEqual(["nok"]);
    expect(valueBasesForDimension("price")).toEqual(["per_kg", "per_100g"]);
    expect(valueUnitsForDimension("health")).toContain("kcal");
    expect(valueBasesForDimension("health")).toEqual(["per_100g"]);
    expect(valueUnitsForDimension("welfare")).toContain("wq_slaughter");
    expect(valueBasesForDimension("welfare")).toEqual(["absolute"]);
    // Miljø blander per_kg/per_100g (LCA) og absolute (biodiversity_risk).
    expect(valueBasesForDimension("environment").sort()).toEqual([
      "absolute",
      "per_100g",
      "per_kg",
    ]);
    expect(valueUnitsForDimension("ethics")).toEqual([]);
  });

  it("hver foreslåtte (enhet, grunnlag) er faktisk skårbar for minst én enhet i dimensjonen", () => {
    for (const dimension of ["health", "environment", "welfare", "price"] as const) {
      const validBases = new Set(valueBasesForDimension(dimension));
      for (const unit of valueUnitsForDimension(dimension)) {
        // Hver enhets tillatte grunnlag skal være en delmengde av dimensjonens foreslåtte grunnlag.
        for (const basis of allowedBasesForValueUnit(unit)) {
          expect(validBases.has(basis), `${unit}/${basis}`).toBe(true);
        }
      }
    }
  });
});

describe("allowedBasesForValueUnit", () => {
  it("speiler grunnlaget scorerne konsumerer", () => {
    expect(allowedBasesForValueUnit("kcal")).toEqual(["per_100g"]);
    expect(allowedBasesForValueUnit("nok")).toEqual(["per_kg", "per_100g"]);
    expect(allowedBasesForValueUnit("kg_co2e")).toEqual(["per_kg", "per_100g"]);
    expect(allowedBasesForValueUnit("biodiversity_risk")).toEqual(["absolute"]);
    expect(allowedBasesForValueUnit("wq_slaughter")).toEqual(["absolute"]);
    expect(allowedBasesForValueUnit("g_per_ml")).toEqual([]);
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

  it("matcher desimaltall uten ledende null («,5»/«.5» = 0,5)", () => {
    expect(crossCheckEnteredNumber("ca ,5 kg per kg", 0.5).matched).toBe(true);
    expect(crossCheckEnteredNumber("ca .5 kg per kg", 0.5).matched).toBe(true);
  });

  it("har skarp toleranse også for små verdier (mg/µg) – fanger ~3x feil", () => {
    // 0,005 vs 0,014: tidligere absoluttgulv (0,01) godtok dette feilaktig.
    expect(crossCheckEnteredNumber("0,014 mg jern", 0.005).matched).toBe(false);
    expect(crossCheckEnteredNumber("0,005 mg jern", 0.005).matched).toBe(true);
  });

  it("ignorerer tall som er del av en etikett (CO2, B12, PM2.5) – ikke kildetall", () => {
    // «CO2e» skal ikke la et innlagt 2-tall matche; det reelle tallet (2,5) skal fortsatt matche.
    expect(crossCheckEnteredNumber("kg CO2e per kg", 2).matched).toBe(false);
    expect(crossCheckEnteredNumber("B12-innhold per 100 g", 12).matched).toBe(false);
    expect(crossCheckEnteredNumber("2,5 kg CO2e per kg", 2.5).matched).toBe(true);
    // Påhengt enhet uten mellomrom beholdes («2,5kg» → 2,5).
    expect(crossCheckEnteredNumber("2,5kg per kg", 2.5).matched).toBe(true);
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

  it("tar med et «typisk spenn» (valueLow/valueHigh/valueSampleSize) når det er konsistent med hovedtallet", () => {
    const ev = buildEnteredEvidence(
      {
        ingredientId: "ing-mvt-bulgurgryn",
        value: 21.9,
        valueLow: 21.9,
        valueHigh: 30,
        valueSampleSize: 4,
        valueUnit: "nok",
        valueBasis: "per_kg",
        freeText: "21,9 kr/kg (Kassalapp)",
        sourceTitle: "Kassalapp",
      },
      { now: NOW, crossCheckMatched: true },
    );
    expect(ev.value).toBe(21.9);
    expect(ev.valueLow).toBe(21.9);
    expect(ev.valueHigh).toBe(30);
    expect(ev.valueSampleSize).toBe(4);
  });

  it("utelater et inkonsistent spenn (value utenfor [low, high]) i stedet for å kaste", () => {
    const ev = buildEnteredEvidence(
      {
        ingredientId: "ing-mvt-bulgurgryn",
        value: 40,
        valueLow: 10,
        valueHigh: 30,
        valueUnit: "nok",
        valueBasis: "per_kg",
        freeText: "40 kr/kg (Kassalapp)",
        sourceTitle: "Kassalapp",
      },
      { now: NOW, crossCheckMatched: true },
    );
    expect(ev.value).toBe(40);
    expect(ev.valueLow).toBeUndefined();
    expect(ev.valueHigh).toBeUndefined();
  });

  it("kaster når enheten ikke har en skåringsdimensjon", () => {
    expect(() =>
      buildEnteredEvidence(
        { ...base, valueUnit: "g_per_ml", valueBasis: "absolute" },
        { now: NOW, crossCheckMatched: true },
      ),
    ).toThrow();
  });

  it("låner næringsbevis med bevart kilde, lavere confidence og «lånt»-merking (borrow_data)", () => {
    const source = EvidenceItem.parse({
      id: "ev-mvt-fiber-storfe",
      subjectType: "ingredient",
      subjectId: "ing-storfe",
      claim: "Fiber per 100 g.",
      dimension: "health",
      value: 2,
      valueUnit: "g_fiber",
      valueBasis: "per_100g",
      source: {
        id: "srcm-mvt",
        sourceType: "database",
        title: "Matvaretabellen",
        retrievedAt: NOW,
      },
      confidence: 0.9,
      retrievedAt: NOW,
    });
    const borrowed = buildBorrowedNutritionEvidence([source], {
      targetIngredientId: "ing-bog",
      sourceIngredientId: "ing-storfe",
      now: NOW,
    });
    expect(borrowed).toHaveLength(1);
    const ev = borrowed[0]!;
    expect(ev.id).toBe("ev-borrow-ing-bog-from-ing-storfe-g_fiber-per_100g");
    expect(ev.subjectId).toBe("ing-bog");
    expect(ev.value).toBe(2);
    expect(ev.valueUnit).toBe("g_fiber");
    expect(ev.source.title).toBe("Matvaretabellen"); // kilde bevart (provenance)
    expect(ev.confidence).toBeLessThanOrEqual(0.4); // lavere – analog usikkerhet
    expect(ev.notes).toContain("Lånt fra");

    // Samme matvare (#683): usikkerheten er den samme som hos utlåneren, og teksten sier ikke «analog».
    const [same] = buildBorrowedNutritionEvidence([source], {
      targetIngredientId: "ing-bog",
      sourceIngredientId: "ing-storfe",
      now: NOW,
      match: "same_food",
    });
    expect(same).toMatchObject({ id: ev.id, value: 2, confidence: 0.9 });
    expect(`${same!.claim} ${same!.notes}`).not.toMatch(/analog/i);
    expect(same!.notes).toContain("Lånt fra");
  });

  it("stedfortreder: 60 % av sikkerheten, men aldri over 0,4", () => {
    expect(proxyNutritionConfidence(0.85)).toBe(0.4); // 0,85 × 0,6 = 0,51 → taket
    expect(proxyNutritionConfidence(0.5)).toBeCloseTo(0.3, 10);
  });

  it("låner kun skårbar næring (hopper over ikke-health/uten tallverdi)", () => {
    const nonHealth = EvidenceItem.parse({
      id: "ev-env",
      subjectType: "ingredient",
      subjectId: "ing-storfe",
      claim: "Klima.",
      dimension: "environment",
      value: 5,
      valueUnit: "kg_co2e",
      valueBasis: "per_kg",
      source: { id: "s", sourceType: "database", title: "X", retrievedAt: NOW },
      confidence: 0.9,
      retrievedAt: NOW,
    });
    expect(
      buildBorrowedNutritionEvidence([nonHealth], {
        targetIngredientId: "ing-bog",
        sourceIngredientId: "ing-storfe",
        now: NOW,
      }),
    ).toEqual([]);
  });

  it("kaster når grunnlaget ikke er ett scoreren konsumerer (f.eks. wq_* må være absolute)", () => {
    expect(() =>
      buildEnteredEvidence(
        { ...base, valueUnit: "wq_slaughter", valueBasis: "per_kg", value: 60 },
        { now: NOW, crossCheckMatched: true },
      ),
    ).toThrow(/grunnlag/);
    // Riktig basis går fint:
    expect(() =>
      buildEnteredEvidence(
        { ...base, valueUnit: "wq_slaughter", valueBasis: "absolute", value: 60 },
        { now: NOW, crossCheckMatched: true },
      ),
    ).not.toThrow();
  });
});
