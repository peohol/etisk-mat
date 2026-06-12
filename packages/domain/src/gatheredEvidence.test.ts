import { describe, expect, it } from "vitest";
import { GatheredEvidence, GatheredEvidenceClaim } from "./gatheredEvidence";

const validClaim = {
  claim: "Røde linser inneholder 24 g protein per 100 g.",
  value: 24,
  valueUnit: "g_protein",
  valueBasis: "per_100g",
  sourceRecordId: "src-matvaretabellen",
  confidence: 0.85,
};

describe("GatheredEvidenceClaim", () => {
  it("validerer en kildebunden tallpåstand", () => {
    expect(GatheredEvidenceClaim.safeParse(validClaim).success).toBe(true);
  });

  it("tallverdi krever både valueUnit og valueBasis", () => {
    const { valueUnit: _u, ...withoutUnit } = validClaim;
    const { valueBasis: _b, ...withoutBasis } = validClaim;
    expect(GatheredEvidenceClaim.safeParse(withoutUnit).success).toBe(false);
    expect(GatheredEvidenceClaim.safeParse(withoutBasis).success).toBe(false);
  });

  it("beskrivende påstand uten verdi er gyldig", () => {
    expect(
      GatheredEvidenceClaim.safeParse({
        claim: "Kilden beskriver forhøyet lakselus-nivå i 2025.",
        sourceRecordId: "src-fiskehelserapporten",
        confidence: 0.7,
      }).success,
    ).toBe(true);
  });
});

describe("GatheredEvidence", () => {
  it("validerer en fagagent-leveranse, også med tom claims-liste", () => {
    const base = {
      dimension: "health",
      subjectType: "ingredient",
      subjectId: "ing-rode-linser",
      coverageSummary: "Matvaretabellen ga belegg for makronæringsstoffene.",
    };
    expect(GatheredEvidence.safeParse({ ...base, claims: [validClaim] }).success).toBe(true);
    expect(
      GatheredEvidence.safeParse({
        ...base,
        claims: [],
        coverageSummary: "Kildeutdragene ga ikke belegg for noen påstander.",
      }).success,
    ).toBe(true);
  });

  it("avviser ukjent dimensjon og manglende oppsummering", () => {
    expect(
      GatheredEvidence.safeParse({
        dimension: "smak",
        subjectType: "ingredient",
        subjectId: "ing-1",
        claims: [],
        coverageSummary: "x",
      }).success,
    ).toBe(false);
    expect(
      GatheredEvidence.safeParse({
        dimension: "health",
        subjectType: "ingredient",
        subjectId: "ing-1",
        claims: [],
      }).success,
    ).toBe(false);
  });
});
