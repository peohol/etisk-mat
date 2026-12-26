import { describe, expect, it } from "vitest";
import {
  animalCalorieShare,
  animalCalorieShareEvidence,
  animalShareTable,
  buildAnimalShareTable,
  COMPOSITE_FOODS,
} from "./animalShare";
import { matvaretabellenImport } from "./snapshot";

describe("animalsk andel av kaloriene i sammensatte varer (#756)", () => {
  it("majones: 6,25 g eggeplomme per 100 g, som er 2,8 % av kaloriene", () => {
    // For hånd fra matvaretabellen.no 26.12.2026: 1 g protein / 16 g · 100 = 6,25 g; · 3,21 = 20,06 kcal.
    const { share, animalPartGramsPer100g, calculation } = animalCalorieShare({
      foodId: "08.009",
      animalPartFoodId: "02.003",
    });
    expect(animalPartGramsPer100g).toBe(6.25);
    expect(share).toBeCloseTo(20.0625 / 705, 12);
    expect(calculation).toContain("20 av 705 kcal (2,8 %)");
  });

  it("beviset har kilde, utregning og sikkerhet, og gjelder bare dyret varen er regnet for", () => {
    const evidence = animalCalorieShareEvidence("ing-mvt-majones", "verpehøne");
    expect(evidence).toMatchObject({
      dimension: "welfare",
      valueUnit: "animal_calorie_share",
      source: { sourceRecordId: "src-matvaretabellen" },
      confidence: 0.5,
    });
    expect(evidence?.notes).toContain("6,3 g råvare per 100 g");
    expect(animalCalorieShareEvidence("ing-mvt-majones", "melkeku")).toBeUndefined();
    expect(animalCalorieShareEvidence("ing-mvt-egg", "verpehøne")).toBeUndefined();
  });

  it("varene finnes i korpuset, med samme kalorier som i tabellen", () => {
    for (const { ingredientId, foodId } of COMPOSITE_FOODS) {
      const kcal = matvaretabellenImport.evidence.find(
        (item) => item.subjectId === ingredientId && item.valueUnit === "kcal",
      );
      expect(kcal?.value).toBe(animalShareTable.foods[foodId]?.calories.quantity);
    }
  });

  it("mangler kilden et tall, blir det en feil og aldri en gjettet andel", () => {
    expect(() => buildAnimalShareTable([], "2026-12-26T00:00:00.000Z")).toThrow();
    expect(() => animalCalorieShare({ foodId: "08.009", animalPartFoodId: "finnes-ikke" })).toThrow(
      /Mangler kildetall/,
    );
    // Byttes varene om, blir «andelen» over 100 %.
    expect(() => animalCalorieShare({ foodId: "02.003", animalPartFoodId: "08.009" })).toThrow(
      /Ugyldig animalsk andel/,
    );
  });
});
