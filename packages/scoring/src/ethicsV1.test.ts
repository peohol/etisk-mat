import { describe, expect, it } from "vitest";
import { Ingredient, Score } from "@etisk-mat/domain";
import { ethicsScoreV1 } from "./index";
import type { WelfareScoreV1Result } from "./index";

const ING_ID = "ing-1";
const TS = "2026-06-01T00:00:00.000Z";

function makeIngredient(overrides: Record<string, unknown> = {}): Ingredient {
  return Ingredient.parse({
    id: ING_ID,
    canonicalName: "Testingrediens",
    slug: "testingrediens",
    category: "kjøtt",
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  });
}

function makeScore(dimension: string, value: number, confidence = 0.8): Score {
  return Score.parse({
    subjectType: "ingredient",
    subjectId: ING_ID,
    dimension,
    basis: "unspecified",
    value,
    confidence,
    formulaVersion: `${dimension}@1.0.0`,
    computedAt: TS,
    explanation: { summary: "Testdelskår.", factors: [], evidenceIds: [], caveats: [] },
    isExampleData: true,
  });
}

function welfareOf(
  value: number,
  criticalFlags: string[] = [],
  confidence = 0.8,
): WelfareScoreV1Result {
  return { applicable: true, score: makeScore("welfare", value, confidence), criticalFlags };
}

const NOT_APPLICABLE: WelfareScoreV1Result = { applicable: false, reason: "Plante." };

function run(
  health: number,
  environment: number,
  welfare: WelfareScoreV1Result,
  ingredientOverrides: Record<string, unknown> = {},
) {
  return ethicsScoreV1(
    {
      ingredient: makeIngredient(ingredientOverrides),
      health: makeScore("health", health),
      environment: makeScore("environment", environment),
      welfare,
    },
    { computedAt: TS },
  );
}

describe("ethicsScoreV1 (ethics@1.0.0)", () => {
  it("bruker vedtatt formel med dyrevelferd: 100·(H/100)^0.30·(M/100)^0.35·(V/100)^0.35", () => {
    const result = run(80, 60, welfareOf(40));
    const expected = 100 * Math.pow(0.8, 0.3) * Math.pow(0.6, 0.35) * Math.pow(0.4, 0.35);
    expect(result.score.value).toBeCloseTo(expected, 6);
    expect(result.score.formulaVersion).toBe("ethics@1.0.0");
    expect(result.score.dimension).toBe("ethics");
    expect(result.veto).toBe(false);
  });

  it("like delskårer gir samme verdi (geometrisk middel er idempotent)", () => {
    const result = run(70, 70, welfareOf(70));
    expect(result.score.value).toBeCloseTo(70, 6);
  });

  it("uten dyrevelferd (planter): 100·(H/100)^0.5·(M/100)^0.5 og kun to faktorer", () => {
    const result = run(81, 49, NOT_APPLICABLE, { category: "grønnsak" });
    expect(result.score.value).toBeCloseTo(100 * Math.pow(0.81, 0.5) * Math.pow(0.49, 0.5), 6);
    expect(result.score.explanation.factors).toHaveLength(2);
  });

  it("geometrisk middel straffer én lav dimensjon hardere enn aritmetisk snitt", () => {
    const result = run(90, 90, welfareOf(5));
    const arithmetic = (90 + 90 + 5) / 3;
    expect(result.score.value).toBeLessThan(arithmetic);
  });

  it("cap: dyrevelferd < 20 → maks 25", () => {
    // Uten cap: 100·(0.9)^0.3·(0.9)^0.35·(0.19)^0.35 ≈ 52 → cappes til 25.
    const result = run(90, 90, welfareOf(19));
    expect(result.score.value).toBe(25);
    expect(result.score.explanation.caveats.some((c) => c.includes("Tak slått inn"))).toBe(true);
  });

  it("cap: miljø < 15 → maks 30 (også uten dyrevelferd)", () => {
    const result = run(90, 14, NOT_APPLICABLE, { category: "grønnsak" });
    expect(result.score.value).toBeLessThanOrEqual(30);
    expect(result.score.explanation.caveats.some((c) => c.includes("Tak slått inn"))).toBe(true);
  });

  it("kritiske velferdsflagg gir etisk veto-markør selv uten cap", () => {
    const result = run(90, 90, welfareOf(60, ["God helse: 10/100 er under kritisk terskel (20)."]));
    expect(result.veto).toBe(true);
    expect(result.vetoReasons).toHaveLength(1);
    expect(result.score.explanation.caveats.some((c) => c.includes("ETISK VETO"))).toBe(true);
  });

  it("confidence er geometrisk middel med samme eksponenter (lavt ledd veier tungt)", () => {
    const result = ethicsScoreV1(
      {
        ingredient: makeIngredient(),
        health: makeScore("health", 70, 0.9),
        environment: makeScore("environment", 70, 0.8),
        welfare: welfareOf(70, [], 0.1),
      },
      { computedAt: TS },
    );
    const expected = Math.pow(0.9, 0.3) * Math.pow(0.8, 0.35) * Math.pow(0.1, 0.35);
    expect(result.score.confidence).toBeCloseTo(expected, 6);
  });

  it("delskår med confidence 0 gir etikk-confidence 0 og tydelig forbehold", () => {
    const result = ethicsScoreV1(
      {
        ingredient: makeIngredient(),
        health: makeScore("health", 70, 0),
        environment: makeScore("environment", 70, 0.8),
        welfare: welfareOf(70),
      },
      { computedAt: TS },
    );
    expect(result.score.confidence).toBe(0);
    expect(result.score.explanation.caveats.some((c) => c.includes("usikker"))).toBe(true);
  });

  it("kaster når animalsk ingrediens mangler dyrevelferdsskår (ingen stille planteformel)", () => {
    expect(() => run(80, 60, NOT_APPLICABLE, { category: "kjøtt" })).toThrow(/dyrevelferdsskår/);
    expect(() => run(80, 60, NOT_APPLICABLE, { category: "fisk_skalldyr" })).toThrow(
      /dyrevelferdsskår/,
    );
  });

  it("kaster på kontraktsbrudd (feil dimensjon eller feil subjekt)", () => {
    expect(() =>
      ethicsScoreV1(
        {
          ingredient: makeIngredient(),
          health: makeScore("environment", 70),
          environment: makeScore("environment", 70),
          welfare: NOT_APPLICABLE,
        },
        { computedAt: TS },
      ),
    ).toThrow(/dimension/);
  });
});
