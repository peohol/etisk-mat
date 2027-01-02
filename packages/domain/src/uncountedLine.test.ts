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

describe("timiankvister og safrantråder (#1140)", () => {
  const line = (canonicalName: string, fields: object) =>
    uncountedLineKind(
      { canonicalName, category: "krydder_urter" },
      { displayUnit: "stk", ...fields },
    );

  it("vises med antallet og trenger ikke vekt", () => {
    const thyme = { countedUnit: "kvist", sourceLines: ["4 sprigs of fresh thyme"] };
    const saffron = {
      countedUnit: "tråd",
      note: "eller 1 ts gul konditorfarge",
      sourceLines: ["8 saffron threads or 1 teaspoon food coloring for yellow rice"],
    };
    expect(line("Timian", thyme)).toBe("herb_sprigs");
    expect(line("Timian", { ...thyme, countedUnit: undefined })).toBe("herb_sprigs");
    expect(line("Safran", saffron)).toBe("spice_threads");
    expect(line("Safran", { ...saffron, countedUnit: undefined })).toBe("spice_threads");
  });

  it.each<[string, object]>([
    ["Timian", { displayUnit: "ts", sourceLines: ["1 tsp thyme"] }],
    ["Timian", { countedUnit: "bunt", sourceLines: ["1 bunch thyme sprigs"] }],
    ["Timian", { countedUnit: "kvist", sourceLines: ["4 sprigs thyme, chopped"] }],
    ["Timian", { countedUnit: "kvist", form: "finhakket" }],
    ["Timian", { countedUnit: "kvist", sourceLines: ["4 sprigs thyme, leaves only"] }],
    ["Timian", { countedUnit: "kvist", sourceLines: ["4 sprigs (5 g) fresh thyme"] }],
    ["Safran", { displayUnit: "ts", sourceLines: ["½ tsp saffron threads"] }],
    ["Safran", { sourceLines: ["1 pinch saffron threads"] }],
    ["Safran", { sourceLines: ["1 packet traditional saffron"] }],
    ["Rosmarin", { countedUnit: "kvist", sourceLines: ["1 sprig rosemary"] }],
    ["Dill", { countedUnit: "kvist" }],
  ])("%s %j trenger fortsatt vekt", (name, fields) => {
    expect(line(name, fields)).toBeUndefined();
  });
});
