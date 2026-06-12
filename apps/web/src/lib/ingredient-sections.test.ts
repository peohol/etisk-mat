import { describe, expect, it } from "vitest";
import { groupIngredientsBySection } from "./ingredient-sections";

interface TestLine {
  id: string;
  section?: string;
}

describe("groupIngredientsBySection", () => {
  it("gir én navnløs gruppe når ingen linjer har seksjon", () => {
    const lines: TestLine[] = [{ id: "a" }, { id: "b" }];
    const groups = groupIngredientsBySection(lines);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.name).toBeUndefined();
    expect(groups[0]?.items.map((item) => item.index)).toEqual([0, 1]);
  });

  it("grupperer etter seksjon i første-forekomst-rekkefølge med originalposisjoner", () => {
    const lines: TestLine[] = [
      { id: "deig", section: "Tomatsaus" },
      { id: "melk", section: "Hvit saus" },
      { id: "tomat", section: "Tomatsaus" },
    ];
    const groups = groupIngredientsBySection(lines);
    expect(groups.map((group) => group.name)).toEqual(["Tomatsaus", "Hvit saus"]);
    expect(groups[0]?.items.map((item) => item.index)).toEqual([0, 2]);
    expect(groups[1]?.items.map((item) => item.index)).toEqual([1]);
  });

  it("samler linjer uten seksjon i én navnløs gruppe der den første står", () => {
    const lines: TestLine[] = [
      { id: "salt" },
      { id: "tomat", section: "Tomatsaus" },
      { id: "pepper" },
    ];
    const groups = groupIngredientsBySection(lines);
    expect(groups.map((group) => group.name)).toEqual([undefined, "Tomatsaus"]);
    expect(groups[0]?.items.map((item) => item.index)).toEqual([0, 2]);
  });
});
