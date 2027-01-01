import { describe, expect, it } from "vitest";
import {
  DEFAULT_REFERENCE_CATEGORY,
  DEFAULT_REFERENCE_CATEGORY_ID,
  REFERENCE_INTAKE_CATEGORIES,
  formatReferencePercent,
  percentOfReferenceIntake,
  referenceCategoryById,
  type ReferenceIntakeCategory,
} from "./referenceIntake";

const FIXTURE: ReferenceIntakeCategory = {
  id: "fixture",
  label: "Fixture",
  referenceEnergyKcal: 2000,
  values: {
    kcal: { amount: 2000, kind: "energy" },
    g_protein: { amount: 50, kind: "RI" },
    g_salt: { amount: 5, kind: "max" },
  },
};

describe("percentOfReferenceIntake", () => {
  it("regner andel av referanseverdien i prosent", () => {
    const result = percentOfReferenceIntake("g_protein", 25, FIXTURE);
    expect(result).not.toBeNull();
    expect(result!.percent).toBeCloseTo(50);
    expect(result!.reference.kind).toBe("RI");
  });

  it("kan gi mer enn 100 % (over referansen)", () => {
    expect(percentOfReferenceIntake("g_salt", 7.5, FIXTURE)!.percent).toBeCloseTo(150);
  });

  it("returnerer null når kategorien ikke har referanse for enheten", () => {
    expect(percentOfReferenceIntake("g_fiber", 10, FIXTURE)).toBeNull();
  });

  it("returnerer null for negativ eller ugyldig mengde (ingen prosent vises)", () => {
    expect(percentOfReferenceIntake("g_protein", -1, FIXTURE)).toBeNull();
    expect(percentOfReferenceIntake("g_protein", Number.NaN, FIXTURE)).toBeNull();
  });

  it("håndterer 0 mengde som 0 %", () => {
    expect(percentOfReferenceIntake("g_protein", 0, FIXTURE)!.percent).toBe(0);
  });
});

describe("formatReferencePercent", () => {
  it("runder til to gjeldende siffer med norsk desimalkomma (repo-eiers eksempler)", () => {
    expect(formatReferencePercent(4.2)).toBe("4,2 %");
    expect(formatReferencePercent(35.1)).toBe("35 %");
    expect(formatReferencePercent(1079.45)).toBe("1100 %");
  });

  it("lar tosifrede/avrundede andeler stå som heltall", () => {
    expect(formatReferencePercent(25)).toBe("25 %");
    expect(formatReferencePercent(149.6)).toBe("150 %");
  });

  it("viser «<1 %» for en liten, men positiv andel (aldri «0 %»)", () => {
    expect(formatReferencePercent(0.4)).toBe("<1 %");
  });

  it("viser «0 %» kun for nøyaktig null", () => {
    expect(formatReferencePercent(0)).toBe("0 %");
  });

  it("gir tom streng for ugyldige/negative tall", () => {
    expect(formatReferencePercent(-5)).toBe("");
    expect(formatReferencePercent(Number.NaN)).toBe("");
  });
});

describe("referansekategorier", () => {
  it("har «Generell (18–70 år)» som standard", () => {
    expect(DEFAULT_REFERENCE_CATEGORY_ID).toBe("general-18-70");
    expect(DEFAULT_REFERENCE_CATEGORY.label).toBe("Generell (18–70 år)");
    expect(referenceCategoryById(DEFAULT_REFERENCE_CATEGORY_ID)).toBe(DEFAULT_REFERENCE_CATEGORY);
  });

  it("faller tilbake til standard for ukjent/utelatt id (multi-kategori-klar)", () => {
    expect(referenceCategoryById(undefined)).toBe(DEFAULT_REFERENCE_CATEGORY);
    expect(referenceCategoryById("finnes-ikke")).toBe(DEFAULT_REFERENCE_CATEGORY);
  });

  it("alle referanseverdier er positive og har en kjent type", () => {
    const kinds = new Set(["RI", "AI", "max", "energy", "interval"]);
    for (const category of REFERENCE_INTAKE_CATEGORIES) {
      expect(category.referenceEnergyKcal).toBeGreaterThan(0);
      for (const [unit, value] of Object.entries(category.values)) {
        expect(value, unit).toBeDefined();
        expect(value!.amount, unit).toBeGreaterThan(0);
        expect(kinds.has(value!.kind), `${unit}: ${value!.kind}`).toBe(true);
      }
    }
  });

  it("totalt sukker måles mot EU-referanseinntaket for sukker (90 g)", () => {
    const total = percentOfReferenceIntake("g_total_sugar", 9, DEFAULT_REFERENCE_CATEGORY);
    expect(total).not.toBeNull();
    expect(total!.reference.amount).toBe(90);
    expect(total!.percent).toBeCloseTo(10);
    // Legacy-aliaset `g_sugar` (raden «Sukkerarter» i oppskriftene) har samme referanse.
    expect(
      percentOfReferenceIntake("g_sugar", 9, DEFAULT_REFERENCE_CATEGORY)!.reference.amount,
    ).toBe(90);
  });

  it("vitamin A måles i RE, som referansen er oppgitt i (#846)", () => {
    // Regnet for hånd: 200 g kokt brokkoli med 22 µg RE per 100 g er 44 µg, og 44 / 750 = 5,87 %.
    const result = percentOfReferenceIntake("µg_vitamin_a_re", 44, DEFAULT_REFERENCE_CATEGORY);
    expect(result!.percent).toBeCloseTo(5.867, 3);
    // RAE har ingen referanse, så vi viser heller ingen prosent enn en som er for lav.
    expect(percentOfReferenceIntake("µg_vitamin_a_rae", 22, DEFAULT_REFERENCE_CATEGORY)).toBeNull();
  });

  it("salt måles mot høyst 5,75 g per dag (2,3 g natrium × 2,5)", () => {
    const result = percentOfReferenceIntake("g_salt", 2.3, DEFAULT_REFERENCE_CATEGORY);
    expect(result!.reference.amount).toBeCloseTo(2.3 * 2.5, 9);
    expect(result!.percent).toBeCloseTo(40, 9);
  });

  it("standardkategorien dekker både makro- og mikronæringsstoffene som vises", () => {
    const v = DEFAULT_REFERENCE_CATEGORY.values;
    // Et representativt utvalg av enhetene nærings­radene er bygget med.
    for (const unit of [
      "kcal",
      "g_protein",
      "g_fat",
      "g_saturated_fat",
      "g_carbohydrate",
      "g_fiber",
      "g_salt",
      "mg_iron",
      "mg_calcium",
      "µg_folate",
      "µg_vitamin_d",
    ] as const) {
      expect(v[unit], unit).toBeDefined();
    }
  });
});
