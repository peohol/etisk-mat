import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient, Score } from "@etisk-mat/domain";
import {
  healthScoreV2,
  mapAddedSugarBurden,
  mapEnergyDensityPer100g,
  mapFatQuality,
  mapCarbohydrateQuality,
  mapFiberDensityPer100kcal,
  mapFiberPer100g,
  mapMicronutrientAdequacy,
  mapProteinDensityPer100kcal,
  mapSaltBurdenPer100g,
  mapSatFatBurdenPer100g,
} from "./index";
import type { IngredientScoringInput } from "./index";

const ING_ID = "ing-1";
const TS = "2026-06-21T00:00:00.000Z";

const SOURCE = {
  id: "src-1",
  sourceType: "manual_entry",
  title: "Testkilde (fixture)",
  retrievedAt: TS,
  retrievalMethod: "manual",
  reliabilityTier: "unknown",
};

function makeIngredient(overrides: Record<string, unknown> = {}): Ingredient {
  return Ingredient.parse({
    id: ING_ID,
    canonicalName: "Testingrediens",
    slug: "testingrediens",
    category: "annet",
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  });
}

function nutrient(
  unit: string,
  value: number,
  overrides: Record<string, unknown> = {},
): EvidenceItem {
  return EvidenceItem.parse({
    id: `ev-${unit}-${value}`,
    subjectType: "ingredient",
    subjectId: ING_ID,
    claim: `${unit} per 100 g`,
    dimension: "health",
    value,
    valueUnit: unit,
    valueBasis: "per_100g",
    source: SOURCE,
    confidence: 0.8,
    retrievedAt: TS,
    ...overrides,
  });
}

function run(evidence: EvidenceItem[], ingredientOverrides: Record<string, unknown> = {}) {
  const input: IngredientScoringInput = {
    ingredient: makeIngredient(ingredientOverrides),
    evidence,
  };
  return healthScoreV2(input, { computedAt: TS });
}

/** Et fullt makro-sett for en sunn, fiberrik plantevare (god referanse). */
function healthyFull(): EvidenceItem[] {
  return [
    nutrient("kcal", 120),
    nutrient("g_protein", 9),
    nutrient("g_fat", 1),
    nutrient("g_carbohydrate", 20),
    nutrient("g_fiber", 8),
    nutrient("g_saturated_fat", 0.2),
    nutrient("g_salt", 0.01),
    nutrient("g_total_sugar", 1),
  ];
}

describe("healthScoreV2 (health@1.3.0)", () => {
  it("produserer en gyldig Score med riktig versjon/dimensjon/grunnlag", () => {
    const score = run(healthyFull());
    expect(() => Score.parse(score)).not.toThrow();
    expect(score.dimension).toBe("health");
    expect(score.formulaVersion).toBe("health@1.3.0");
    expect(score.basis).toBe("per_100g");
    expect(score.value).toBeGreaterThanOrEqual(1);
    expect(score.value).toBeLessThanOrEqual(100);
  });

  it("merker seg som heuristisk nutrient profiling og lister avgrensningene", () => {
    const score = run(healthyFull());
    expect(score.explanation.caveats.some((c) => c.includes("nutrient profiling"))).toBe(true);
    const notScored = score.explanation.caveats.find((c) => c.includes("Ikke vurdert"));
    expect(notScored).toContain("matrise");
    expect(notScored).toContain("biotilgjengelighet");
    expect(notScored).toContain("utfallsdata");
  });

  // Første treff per enhet vinner, så den varierte enheten settes FØRST (overstyrer base).
  it("belønner fiber per 100 g (mer fiber → høyere skår, alt annet likt)", () => {
    const low = run([nutrient("g_fiber", 1), ...baseMacros()]);
    const high = run([nutrient("g_fiber", 9), ...baseMacros()]);
    expect(high.value).toBeGreaterThan(low.value);
  });

  it("belønner protein per 100 kcal (mer protein per energi → høyere skår)", () => {
    const low = run([nutrient("g_protein", 2), ...baseMacros()]);
    const high = run([nutrient("g_protein", 12), ...baseMacros()]);
    expect(high.value).toBeGreaterThan(low.value);
  });

  it("straffer høy energitetthet moderat (høyere kcal/100 g → lavere skår)", () => {
    const lean = run([nutrient("kcal", 90), ...baseMacros()]);
    const dense = run([nutrient("kcal", 800), ...baseMacros()]);
    expect(dense.value).toBeLessThan(lean.value);
  });

  it("straffer salt (mer salt → lavere skår)", () => {
    const low = run([nutrient("g_salt", 0.1), ...baseMacros()]);
    const high = run([nutrient("g_salt", 3), ...baseMacros()]);
    expect(high.value).toBeLessThan(low.value);
  });

  it("straffer mettet fett (mer mettet fett → lavere skår)", () => {
    const low = run([nutrient("g_saturated_fat", 0.5), ...baseMacros()]);
    const high = run([nutrient("g_saturated_fat", 20), ...baseMacros()]);
    expect(high.value).toBeLessThan(low.value);
  });

  it("straffer tilsatt sukker HARDERE enn totalt sukker for samme gram-mengde", () => {
    // mapAddedSugarBurden: tilsatt 10 g gir lavere (verre) verdi enn totalt 10 g som proxy.
    const added = mapAddedSugarBurden(10, 10)!;
    const totalProxy = mapAddedSugarBurden(undefined, 10)!;
    expect(added.usedProxy).toBe(false);
    expect(totalProxy.usedProxy).toBe(true);
    expect(added.value).toBeLessThan(totalProxy.value);
  });

  it("bruker totalt sukker som proxy KUN når tilsatt sukker mangler, med caveat og lavere confidence", () => {
    const withAdded = run([nutrient("g_added_sugar", 5), ...baseMacros()]);
    const proxyOnly = run(baseMacros());
    expect(proxyOnly.explanation.caveats.some((c) => c.toLowerCase().includes("proxy"))).toBe(true);
    expect(withAdded.explanation.caveats.some((c) => c.toLowerCase().includes("proxy"))).toBe(
      false,
    );
    // Proxy-straffen senker confidence sammenlignet med å ha ekte tilsatt-sukker-data.
    expect(proxyOnly.confidence).toBeLessThan(withAdded.confidence);
  });

  it("vurderer karbohydratkvalitet (fiber/karbo og sukker/karbo)", () => {
    // Høy fiber + lavt sukker per karbo → bedre enn lav fiber + høyt sukker.
    const good = mapCarbohydrateQuality(8, 1, 20)!;
    const bad = mapCarbohydrateQuality(0.5, 18, 20)!;
    expect(good.value).toBeGreaterThan(bad.value);
  });

  it("vurderer fettkvalitet via mettet fett / totalt fett", () => {
    const good = mapFatQuality(1, 20)!; // lav andel mettet
    const bad = mapFatQuality(15, 20)!; // høy andel mettet
    expect(good.value).toBeGreaterThan(bad.value);
    expect(mapFatQuality(1, 0)).toBeNull(); // krever fett > 0
  });

  it("håndterer manglende data uten å anta null: belastning krever salt+mettet fett+sukker", () => {
    // Kun fiber/protein → A tilgjengelig, men B (belastning) IKKE (mangler salt/mettet fett/sukker).
    const score = run([nutrient("g_fiber", 5), nutrient("g_protein", 5), nutrient("kcal", 100)]);
    const burden = score.explanation.factors.find((f) => f.label === "Uheldig næringsbelastning");
    expect(burden?.note).toContain("Ikke tilgjengelig");
    // Mangelfull dekning → lavere confidence enn ved full profil.
    expect(score.confidence).toBeLessThan(run(healthyFull()).confidence);
  });

  it("uten helsedata: nedre grense og confidence 0, med tydelig forbehold", () => {
    const score = run([]);
    expect(score.value).toBe(1);
    expect(score.confidence).toBe(0);
    expect(score.explanation.caveats.some((c) => c.includes("Ingen helsedata"))).toBe(true);
  });

  it("vekter A/B/C med renormalisering: faktorvekter summerer til de databærende 90/90 = 1 minus reservert", () => {
    const score = run(healthyFull());
    // Tre databærende delskårer, hver med vekt/90. Summen = 90/90 = 1 når alle tre er tilgjengelige.
    const totalWeight = score.explanation.factors.reduce((s, f) => s + (f.weight ?? 0), 0);
    expect(totalWeight).toBeCloseTo(1, 5);
  });

  it("inkluderer mikronæringsstoffer i gunstig næringstetthet når de finnes", () => {
    const withoutMicro = run(healthyFull());
    const withMicro = run([...healthyFull(), nutrient("mg_iron", 5), nutrient("mg_vitamin_c", 40)]);
    // Jern/C-vitamin per energi øker den gunstige næringstettheten her.
    expect(withMicro.value).toBeGreaterThanOrEqual(withoutMicro.value);
    expect(
      withMicro.explanation.factors.find((f) => f.label === "Gunstig næringstetthet")?.note,
    ).toContain("mikronæring");
  });
});

describe("health@1.2.1 rene avbildningsfunksjoner", () => {
  it("mapEnergyDensityPer100g: lav tetthet ~100, høy tetthet lavere", () => {
    expect(mapEnergyDensityPer100g(90).value).toBe(100);
    expect(mapEnergyDensityPer100g(900).value).toBeLessThan(mapEnergyDensityPer100g(300).value);
  });

  it("mapProteinDensityPer100kcal: null uten energi, ellers stigende med protein", () => {
    expect(mapProteinDensityPer100kcal(10, 0)).toBeNull();
    expect(mapProteinDensityPer100kcal(10, 100)!.value).toBeGreaterThan(
      mapProteinDensityPer100kcal(2, 100)!.value,
    );
  });

  it("mapMicronutrientAdequacy: null uten mikronæring, ellers snitt av dekningsratio", () => {
    expect(mapMicronutrientAdequacy({})).toBeNull();
    const m = mapMicronutrientAdequacy({ mg_iron: 0.45, mg_vitamin_c: 4 })!;
    expect(m.value).toBeCloseTo(100, 0); // begge på referansetetthet → full dekning
    expect(m.count).toBe(2);
  });
});

// Regresjonsvakt for KALIBRERINGEN (health@1.2.1, ADR 0101): tersklene skal treffe de kildebelagte
// referanseverdiene nøyaktig. Endres en konstant uten kilde, ryker en av disse.
describe("health@1.2.1 kalibreringsanker (kildebelagte referanser)", () => {
  it("fiber: EU «høyt fiberinnhold» = 6 g/100 g eller 3 g/100 kcal → full delpoeng", () => {
    expect(mapFiberPer100g(6).value).toBeCloseTo(100, 5);
    expect(mapFiberPer100g(3).value).toBeCloseTo(50, 5);
    expect(mapFiberDensityPer100kcal(3, 100)!.value).toBeCloseTo(100, 5);
  });

  it("protein: EU «høyt proteininnhold» = 20 E% = 5 g/100 kcal → full delpoeng", () => {
    expect(mapProteinDensityPer100kcal(5, 100)!.value).toBeCloseTo(100, 5);
    expect(mapProteinDensityPer100kcal(2.5, 100)!.value).toBeCloseTo(50, 5); // 10 E% = «kilde til protein»
  });

  it("energitetthet: WCRF lav (< 125 kcal/100 g) er fri; 400 kcal/100 g → ~41 trekk", () => {
    expect(mapEnergyDensityPer100g(125).value).toBeCloseTo(100, 5);
    expect(mapEnergyDensityPer100g(400).value).toBeCloseTo(58.75, 2); // 100 − (400−125)·0,15
  });

  it("salt: FSA-trafikklys rødt (1,5 g/100 g) → ~45 trekk (verdi 55)", () => {
    expect(mapSaltBurdenPer100g(1.5).value).toBeCloseTo(55, 5); // 100 − 1,5·30
    expect(mapSaltBurdenPer100g(0.3).value).toBeCloseTo(91, 5); // EU «lavt saltinnhold» → mildt trekk
  });

  it("mettet fett: FSA-trafikklys rødt (5 g/100 g) → 50 trekk (verdi 50, midtpunkt)", () => {
    expect(mapSatFatBurdenPer100g(5).value).toBeCloseTo(50, 5); // 100 − 5·10
    expect(mapSatFatBurdenPer100g(1.5).value).toBeCloseTo(85, 5); // EU «lavt innhold av mettet fett»
  });
});

/** Makrosett uten den varierte komponenten, så enkelttester isolerer effekten. */
function baseMacros(): EvidenceItem[] {
  return [
    nutrient("kcal", 150),
    nutrient("g_protein", 5),
    nutrient("g_fat", 3),
    nutrient("g_carbohydrate", 20),
    nutrient("g_fiber", 4),
    nutrient("g_saturated_fat", 1),
    nutrient("g_salt", 0.2),
    nutrient("g_total_sugar", 3),
  ];
}
