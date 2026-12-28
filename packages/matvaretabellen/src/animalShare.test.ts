import { describe, expect, it } from "vitest";
import {
  animalCalorieShare,
  animalCalorieShareEvidence,
  animalShareTable,
  buildAnimalShareTable,
  COMPOSITE_FOODS,
} from "./animalShare";
import { matvaretabellenImport } from "./snapshot";

const mayonnaise = { foodId: "08.009", animalPartFoodId: "02.003", tracer: "Protein" } as const;

describe("animalsk andel av kaloriene i sammensatte varer (#756)", () => {
  it("majones: 6,25 g eggeplomme per 100 g, som er 2,8 % av kaloriene", () => {
    // For hånd fra matvaretabellen.no 26.12.2026: 1 g protein / 16 g · 100 = 6,25 g; · 3,21 = 20,06 kcal.
    const { share, animalPartGramsPer100g, calculation } = animalCalorieShare(mayonnaise);
    expect(animalPartGramsPer100g).toBe(6.25);
    expect(share).toBeCloseTo(20.0625 / 705, 12);
    expect(calculation).toContain("20 av 705 kcal (2,8 %)");
  });

  it("challah: 17,2 % av kaloriene er egg, lånt fra brioche med kolesterol som sporstoff (#928)", () => {
    // For hånd fra matvaretabellen.no 28.12.2026: 160 mg / 319 mg · 100 = 50,16 g egg; · 1,49 = 74,73 av 435 kcal.
    const evidence = animalCalorieShareEvidence("ing-challah", "verpehøne");
    expect(evidence?.value).toBeCloseTo(0.1718, 4);
    expect(evidence?.confidence).toBeLessThan(0.5);
    expect(evidence?.claim).toBe(
      "Bare egget i challah teller som animalsk. Andelen er anslått fra brioche.",
    );
    expect(evidence?.notes).toContain("Brioche (05.501) har 160 mg kolesterol per 100 g");
    expect(evidence?.notes).toContain("75 av 435 kcal (17,2 %)");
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
    // En vare som låner andelen fra en lignende vare, har egne kalorier.
    for (const { ingredientId, foodId } of COMPOSITE_FOODS.filter(({ standIn }) => !standIn)) {
      const kcal = matvaretabellenImport.evidence.find(
        (item) => item.subjectId === ingredientId && item.valueUnit === "kcal",
      );
      expect(kcal?.value).toBe(animalShareTable.foods[foodId]?.calories.quantity);
    }
  });

  it("mangler kilden et tall, blir det en feil og aldri en gjettet andel", () => {
    expect(() => buildAnimalShareTable([], "2026-12-26T00:00:00.000Z")).toThrow();
    expect(() => animalCalorieShare({ ...mayonnaise, animalPartFoodId: "finnes-ikke" })).toThrow(
      /Mangler kildetall/,
    );
    // Olje og brød uten egg har ikke kolesterol, så varen kan ikke få andelen 0.
    const loaf = structuredClone(animalShareTable);
    loaf.foods["05.501"]!.tracers.Kolest.quantity = 0;
    expect(() =>
      animalCalorieShare({ foodId: "05.501", animalPartFoodId: "02.001", tracer: "Kolest" }, loaf),
    ).toThrow(/Ugyldig animalsk andel/);
    // Byttes varene om, blir «andelen» over 100 %.
    expect(() =>
      animalCalorieShare({ ...mayonnaise, foodId: "02.003", animalPartFoodId: "08.009" }),
    ).toThrow(/Ugyldig animalsk andel/);
  });
});
