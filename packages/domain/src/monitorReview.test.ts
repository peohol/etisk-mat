import { describe, expect, it } from "vitest";
import { MonitorReview, monitorReviewSchemaFor } from "./monitorReview";

const base = {
  subjectType: "ingredient" as const,
  triggerReason: "Årlig re-review forfalt.",
  diffSummary: "Ingen vesentlige endringer funnet i godkjente kilder.",
  recommendedNextStep: "Behold gjeldende vurdering; ny kontroll om 12 måneder.",
  confidence: 0.7,
};

describe("MonitorReview", () => {
  it("godtar 'ingen review' med impact none og fyller defaults", () => {
    const parsed = MonitorReview.parse({
      ...base,
      shouldReview: false,
      likelyScoreImpact: "none",
    });
    expect(parsed.newFindings).toEqual([]);
  });

  it("avviser shouldReview=false med antatt skårpåvirkning", () => {
    const result = MonitorReview.safeParse({
      ...base,
      shouldReview: false,
      likelyScoreImpact: "medium",
    });
    expect(result.success).toBe(false);
  });

  it("godtar anbefalt review med funn og impact", () => {
    const parsed = MonitorReview.parse({
      ...base,
      shouldReview: true,
      likelyScoreImpact: "high",
      newFindings: [
        {
          description: "Oppdaterte nordiske kostråd for matgruppen.",
          url: "https://www.helsedirektoratet.no/kostrad",
          relevance: "Endrer grunnlaget for helsedimensjonen.",
        },
      ],
    });
    expect(parsed.newFindings).toHaveLength(1);
  });

  it("avviser ugyldig URL i funn", () => {
    const result = MonitorReview.safeParse({
      ...base,
      shouldReview: true,
      likelyScoreImpact: "low",
      newFindings: [{ description: "X", url: "ikke-en-url", relevance: "Y" }],
    });
    expect(result.success).toBe(false);
  });

  it("monitorReviewSchemaFor avviser feil subjectType", () => {
    const forRecipe = monitorReviewSchemaFor("recipe");
    const ingredientReview = { ...base, shouldReview: false, likelyScoreImpact: "none" as const };
    expect(MonitorReview.safeParse(ingredientReview).success).toBe(true);
    expect(forRecipe.safeParse(ingredientReview).success).toBe(false);
  });
});
