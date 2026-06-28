import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient, Score } from "@etisk-mat/domain";
import { environmentScoreV1 } from "./index";
import type { IngredientScoringInput } from "./index";

const ING_ID = "ing-1";
const TS = "2026-06-01T00:00:00.000Z";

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

let evSeq = 0;
function lca(unit: string, value: number, overrides: Record<string, unknown> = {}): EvidenceItem {
  evSeq += 1;
  return EvidenceItem.parse({
    id: `ev-${unit}-${evSeq}`,
    subjectType: "ingredient",
    subjectId: ING_ID,
    claim: `${unit} per kg`,
    dimension: "environment",
    value,
    valueUnit: unit,
    valueBasis: "per_kg",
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
  return environmentScoreV1(input, { computedAt: TS });
}

describe("environmentScoreV1 (environment@1.1.0)", () => {
  it("produserer en gyldig Score med riktig versjon/dimensjon/grunnlag", () => {
    const score = run([lca("kg_co2e", 3)]);
    expect(() => Score.parse(score)).not.toThrow();
    expect(score.dimension).toBe("environment");
    expect(score.formulaVersion).toBe("environment@1.1.0");
    expect(score.value).toBeGreaterThanOrEqual(1);
    expect(score.value).toBeLessThanOrEqual(100);
  });

  it("har en faktor per databærende delskår (seks totalt), med vekter som summerer til 1", () => {
    // Re-skopet (ADR 0096): logistikk-delskåren (uten kilde for noen oppskrift) er tatt ut.
    const score = run([lca("kg_co2e", 3)]);
    expect(score.explanation.factors).toHaveLength(6);
    const totalWeight = score.explanation.factors.reduce((s, f) => s + (f.weight ?? 0), 0);
    expect(totalWeight).toBeCloseTo(1, 5);
  });

  it("re-normaliserer: kun klima → verdien er klima-delskåren (log-avbildning)", () => {
    // 3 kg CO2e/kg → 100 − 20·log2(4) = 60.
    const score = run([lca("kg_co2e", 3)]);
    expect(score.value).toBeCloseTo(60, 5);
  });

  it("kombinerer klima og areal vektet (25 vs 15)", () => {
    // Klima: 3 → 60. Areal: 3 m²/kg → 100 − 16·log2(4) = 68.
    // Re-normalisert: (25·60 + 15·68)/40 = (1500+1020)/40 = 63.
    const score = run([lca("kg_co2e", 3), lca("m2_land", 3)]);
    expect(score.value).toBeCloseTo(63, 5);
  });

  it("normaliserer per_100g-bevis til per kg", () => {
    // 0.3 kg CO2e per 100 g = 3 per kg → 60.
    const score = run([lca("kg_co2e", 0.3, { valueBasis: "per_100g" })]);
    expect(score.value).toBeCloseTo(60, 5);
  });

  it("scenarioer: konservativt (verste) estimat publiseres og sprik senker confidence", () => {
    // To klimascenarioer 1 og 3 → konservativt 3 → 60; samsvar = 1/3.
    const score = run([lca("kg_co2e", 1), lca("kg_co2e", 3)]);
    expect(score.value).toBeCloseTo(60, 5);
    // confidence = dekning (25/90, ADR 0096) × bevis 0.8 × samsvar (1/3).
    expect(score.confidence).toBeCloseTo((25 / 90) * 0.8 * (1 / 3), 5);
    expect(score.explanation.caveats.some((c) => c.includes("konservativt"))).toBe(true);
    const climate = score.explanation.factors.find((f) => f.label === "Klimagassutslipp");
    expect(climate?.note).toContain("2 scenarioer");
    expect(climate?.evidenceIds).toHaveLength(2);
  });

  it("dekning og confidence måles mot de databærende delskårene (ADR 0096)", () => {
    // Klima + areal + vann = 25+15+10 = 50 av 90 → coverage 50/90 × 0.8 × samsvar 1.
    const score = run([lca("kg_co2e", 3), lca("m2_land", 3), lca("l_water", 100)]);
    expect(score.confidence).toBeCloseTo((50 / 90) * 0.8, 5);
  });

  it("biodiversitet og avskoging tennes fra biodiversity_risk (direkte [0,100], basis absolute)", () => {
    const score = run([
      EvidenceItem.parse({
        id: "ev-bio-1",
        subjectType: "ingredient",
        subjectId: ING_ID,
        claim: "soya avskogingsrisiko",
        dimension: "environment",
        value: 25,
        valueUnit: "biodiversity_risk",
        valueBasis: "absolute",
        source: SOURCE,
        confidence: 0.3,
        retrievedAt: TS,
      }),
    ]);
    const bio = score.explanation.factors.find((f) => f.label === "Biodiversitet og avskoging");
    expect(bio).toBeDefined();
    expect((bio?.note ?? "").includes("Ikke tilgjengelig")).toBe(false);
    expect(score.value).toBeGreaterThan(1);
  });

  it("pesticid-/økotoksisk belastning tennes fra ctue_ecotox", () => {
    const score = run([lca("ctue_ecotox", 10)]);
    const pest = score.explanation.factors.find(
      (f) => f.label === "Pesticid- og økotoksisk belastning",
    );
    expect(pest).toBeDefined();
    expect((pest?.note ?? "").includes("Ikke tilgjengelig")).toBe(false);
    expect(score.value).toBeGreaterThan(1);
  });

  it("eutrofiering og forsuring tennes fra g_so2e + g_po4e (snitt av to avbildninger)", () => {
    const score = run([lca("g_so2e", 10), lca("g_po4e", 10)]);
    const eutr = score.explanation.factors.find((f) => f.label === "Eutrofiering og forsuring");
    expect(eutr).toBeDefined();
    // Note skal IKKE merkes «Ikke tilgjengelig» når data finnes.
    expect((eutr?.note ?? "").includes("Ikke tilgjengelig")).toBe(false);
    // Bare denne delskåren har data → verdien er dens egen [0,100]-verdi.
    expect(score.value).toBeGreaterThan(1);
    // Bare eutrofiering har data her → de øvrige fem databærende delskårene er utilgjengelige.
    const unavailable = score.explanation.factors.filter((f) =>
      (f.note ?? "").includes("Ikke tilgjengelig"),
    );
    expect(unavailable).toHaveLength(5);
  });

  it("vannbruk merkes som uvektet volum (knapphetsvekting mangler)", () => {
    const score = run([lca("l_water", 100)]);
    expect(score.explanation.caveats.some((c) => c.includes("vannknapt"))).toBe(true);
  });

  it("knapphetsvektet vann foretrekkes over rått volum (ingen uvektet-volum-forbehold)", () => {
    const score = run([lca("l_water", 100), lca("l_water_scarcity", 1000)]);
    // Når knapphetsvektet vann finnes, skal proxy-forbeholdet IKKE vises.
    expect(score.explanation.caveats.some((c) => c.includes("vannknapt"))).toBe(false);
    const water = score.explanation.factors.find((f) => f.label === "Vannbruk");
    expect((water?.note ?? "").includes("knapphetsvektet")).toBe(true);
  });

  it("uten miljødata: nedre grense og confidence 0, med tydelig forbehold", () => {
    const score = run([]);
    expect(score.value).toBe(1);
    expect(score.confidence).toBe(0);
    expect(score.explanation.caveats.some((c) => c.includes("Ingen miljødata"))).toBe(true);
  });

  it("databærende delskårer uten data for DENNE oppskriften merkes ikke tilgjengelig; logistikk er ute av formelen", () => {
    const score = run([lca("kg_co2e", 3), lca("m2_land", 3), lca("l_water", 100)]);
    // Klima/areal/vann dekket → biodiversitet/eutrofiering/pesticider gjenstår (3). Logistikk er
    // ikke lenger en del av formelen, men nevnes som forbehold.
    const unavailable = score.explanation.factors.filter((f) =>
      (f.note ?? "").includes("Ikke tilgjengelig"),
    );
    expect(unavailable).toHaveLength(3);
    const notYet = score.explanation.caveats.find((c) => c.includes("Ikke vurdert ennå"));
    expect(notYet).toBeDefined();
    expect(notYet).toContain("logistikk");
  });

  it("ignorerer bevis for feil ingrediens / feil dimensjon / feil basis", () => {
    const score = run([
      lca("kg_co2e", 3, { subjectId: "annen" }),
      lca("m2_land", 3, { dimension: "health" }),
      lca("l_water", 100, { valueBasis: "per_serving" }),
    ]);
    expect(score.value).toBe(1);
    expect(score.confidence).toBe(0);
  });
});
