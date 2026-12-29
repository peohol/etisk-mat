import { describe, expect, it } from "vitest";
import type { EvidenceItem } from "@etisk-mat/domain";
import { describeCurrentNutrition } from "./current-nutrition-core";

function kcal(id: string, subjectId: string, value: number): EvidenceItem {
  return {
    id,
    subjectType: "ingredient",
    subjectId,
    claim: `Energi (kcal): ${value} kcal per 100 g`,
    dimension: "health",
    value,
    valueUnit: "kcal",
    valueBasis: "per_100g",
    confidence: 0.85,
    retrievedAt: "2026-12-10T00:00:00.000Z",
  } as EvidenceItem;
}

const NONE = { corpusEvidence: [], borrowedEvidence: [], borrow: null, snapshot: null };

describe("næringstallene kontrolløren ser (get_ingredient)", () => {
  it("viser tallene fra en versjonert Matvaretabellen-rad med matvarekode", () => {
    const result = describeCurrentNutrition("ing-mozzarella", {
      ...NONE,
      borrowedEvidence: [kcal("db-1", "ing-mozzarella", 255)],
      snapshot: { foodId: "01.066", foodName: "Mozzarella, norsk", nutritionMatch: "same_food" },
    });
    expect(result?.origin).toBe("matvaretabellen_rad");
    expect(result?.foodId).toBe("01.066");
    expect(result?.source).toContain("Mozzarella, norsk");
    expect(result).toMatchObject({ match: "same_food", confidence: 0.85 });
    expect(result?.values).toEqual([
      { claim: "Energi (kcal): 255 kcal per 100 g", value: 255, unit: "kcal", basis: "per_100g" },
    ]);
  });

  it("sier fra når raden er fra USDA (#941)", () => {
    const result = describeCurrentNutrition("ing-saus", {
      ...NONE,
      borrowedEvidence: [kcal("db-2", "ing-saus", 11)],
      snapshot: {
        foodId: "174527",
        foodName: "Sauce, hot",
        nutritionMatch: "same_food",
        sourceRecordId: "src-usda-fooddata-central",
      },
    });
    expect(result?.origin).toBe("usda_rad");
    expect(result?.source).toBe("USDA FoodData Central: «Sauce, hot» (matvarekode 174527)");
  });

  it("et lån går foran raden og viser utlåneren", () => {
    const result = describeCurrentNutrition("ing-kjernemelk", {
      ...NONE,
      borrowedEvidence: [kcal("b-1", "ing-kjernemelk", 64)],
      borrow: { nutritionFrom: { id: "ing-mvt-melk", name: "Melk", slug: "melk" } },
      snapshot: { foodId: "01.001", foodName: "Noe annet", nutritionMatch: "same_food" },
    });
    expect(result?.origin).toBe("lån");
    expect(result?.lenderId).toBe("ing-mvt-melk");
    // Utlåneren er en stedfortreder når ingenting annet er sagt (#683).
    expect(result?.match).toBe("proxy");
  });

  it("korpusets egne tall går først, og uten tall gis null", () => {
    expect(
      describeCurrentNutrition("ing-mvt-havregryn", {
        ...NONE,
        corpusEvidence: [kcal("c-1", "ing-mvt-havregryn", 369)],
        borrowedEvidence: [kcal("b-2", "ing-mvt-havregryn", 1)],
      })?.origin,
    ).toBe("korpus");
    expect(describeCurrentNutrition("ing-ingenting", NONE)).toBeNull();
  });
});
