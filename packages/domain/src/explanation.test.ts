import { describe, expect, it } from "vitest";
import { Explanation } from "./explanation";

describe("Explanation", () => {
  it("godtar gyldig forklaring og fyller default caveats", () => {
    const parsed = Explanation.parse({
      subjectType: "ingredient",
      shortText: "Gulrot er et næringsrikt og rimelig valg.",
      technicalText: "Basert på Matvaretabellen (fiber per 100 g). Confidence 0.7.",
    });
    expect(parsed.caveats).toEqual([]);
  });

  it("avviser tomme forklaringstekster", () => {
    expect(
      Explanation.safeParse({
        subjectType: "recipe",
        shortText: "",
        technicalText: "Noe teknisk.",
      }).success,
    ).toBe(false);
    expect(
      Explanation.safeParse({
        subjectType: "recipe",
        shortText: "Kort.",
        technicalText: "",
      }).success,
    ).toBe(false);
  });

  it("avviser ukjent subjectType", () => {
    const result = Explanation.safeParse({
      subjectType: "menu",
      shortText: "Kort.",
      technicalText: "Teknisk.",
    });
    expect(result.success).toBe(false);
  });
});
