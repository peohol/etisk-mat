import { describe, expect, it } from "vitest";
import { Score } from "@etisk-mat/domain";
import {
  CURRENT_RECIPE_FORMULA_VERSIONS,
  isScoreStale,
  planReassessment,
  staleScoreDimensions,
} from "./reassess";

const TS = "2026-06-13T00:00:00.000Z";

function score(dimension: string, formulaVersion: string): Score {
  return Score.parse({
    subjectType: "recipe",
    subjectId: "recipe-x",
    dimension,
    value: 70,
    confidence: 0.8,
    formulaVersion,
    computedAt: TS,
    explanation: { summary: "Test", factors: [], evidenceIds: [], caveats: [] },
    isExampleData: false,
  });
}

describe("isScoreStale", () => {
  it("er utdatert når formelversjonen avviker fra gjeldende", () => {
    expect(isScoreStale(score("health", "health-recipe@0.9.0"))).toBe(true);
  });
  it("er ikke utdatert på gjeldende versjon", () => {
    expect(isScoreStale(score("health", CURRENT_RECIPE_FORMULA_VERSIONS.health!))).toBe(false);
  });
  it("dimensjoner uten oppskrifts-formel (pris) regnes aldri som utdaterte", () => {
    expect(isScoreStale(score("price", "noe@0.1.0"))).toBe(false);
  });
});

describe("staleScoreDimensions", () => {
  it("returnerer distinkte utdaterte dimensjoner", () => {
    const dims = staleScoreDimensions([
      score("health", "health-recipe@0.9.0"),
      score("environment", CURRENT_RECIPE_FORMULA_VERSIONS.environment!),
      score("ethics", "ethics-recipe@0.9.0"),
    ]);
    expect(dims).toEqual(["health", "ethics"]);
  });
});

describe("planReassessment", () => {
  it("velger kun publiserte kandidater med utdaterte skårer", () => {
    const candidates = [
      { id: "c-pub-stale", status: "published", recipeId: "r1" },
      { id: "c-pub-fresh", status: "published", recipeId: "r2" },
      { id: "c-draft", status: "scored", recipeId: "r3" },
    ];
    const scoresByCandidate = new Map<string, Score[]>([
      ["c-pub-stale", [score("health", "health-recipe@0.9.0")]],
      ["c-pub-fresh", [score("health", CURRENT_RECIPE_FORMULA_VERSIONS.health!)]],
      ["c-draft", [score("health", "health-recipe@0.9.0")]], // ikke publisert ⇒ ignoreres
    ]);
    const plan = planReassessment({ candidates, scoresByCandidate });
    expect(plan).toEqual([
      { candidateId: "c-pub-stale", recipeId: "r1", staleDimensions: ["health"] },
    ]);
  });

  it("gir tom plan når ingenting er utdatert", () => {
    const plan = planReassessment({
      candidates: [{ id: "c1", status: "published" }],
      scoresByCandidate: new Map([
        ["c1", [score("health", CURRENT_RECIPE_FORMULA_VERSIONS.health!)]],
      ]),
    });
    expect(plan).toEqual([]);
  });
});
