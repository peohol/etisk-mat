import { describe, expect, it } from "vitest";
import type { IngredientCategory } from "./ingredient";
import { uncountedLineKind } from "./uncountedLine";

const kind = (
  canonicalName: string,
  category: IngredientCategory,
  countedUnit?: string,
  displayUnit: "stk" | "g" | "ss" = "stk",
) => uncountedLineKind({ canonicalName, category }, { displayUnit, countedUnit });

describe("telte linjer uten vekt", () => {
  it("urter i blader og hele krydder hver for seg (#957)", () => {
    expect(kind("Basilikum", "krydder_urter", "blad")).toBe("herb_leaves");
    expect(kind("Salvie", "krydder_urter", "blader")).toBe("herb_leaves");
    expect(kind("Laurbærblad", "krydder_urter", "blad")).toBe("whole_spice");
  });

  it("oppgir kilden vekten av bladene, skal den brukes", () => {
    const leaves = (sourceLine: string) =>
      uncountedLineKind(
        { canonicalName: "Basilikum", category: "krydder_urter" },
        { displayUnit: "stk", countedUnit: "blad", sourceLines: [sourceLine] },
      );
    expect(leaves("12 basil leaves")).toBe("herb_leaves");
    expect(leaves("12 basilikumblader (10 g)")).toBeUndefined();
  });

  it("gjelder ikke andre mål, og ikke bladgrønnsaker", () => {
    expect(kind("Basilikum", "krydder_urter", "bunt")).toBeUndefined();
    expect(kind("Basilikum", "krydder_urter", "kvist")).toBeUndefined();
    expect(kind("Basilikum", "krydder_urter")).toBeUndefined();
    expect(kind("Basilikum", "krydder_urter", undefined, "g")).toBeUndefined();
    expect(kind("Basilikum", "krydder_urter", undefined, "ss")).toBeUndefined();
    for (const name of ["Salat", "Spinat", "Kål"]) {
      expect(kind(name, "grønnsak", "blad")).toBeUndefined();
    }
  });
});
