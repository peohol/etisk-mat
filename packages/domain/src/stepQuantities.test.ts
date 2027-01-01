import { describe, expect, it } from "vitest";
import type { DisplayUnit } from "./units";
import { stepQuantityProblems } from "./stepQuantities";

const LINES = [
  { displayQuantity: 6, displayUnit: "stk" as const },
  { displayQuantity: 0.5, displayUnit: "ts" as const },
  {},
];
const step = (
  id: string,
  ...refs: [position: number, quantity?: number, unit?: DisplayUnit][]
) => ({
  id,
  ingredientRefs: refs.map(([recipeIngredientPosition, displayQuantity, displayUnit]) => ({
    recipeIngredientPosition,
    ...(displayQuantity === undefined ? {} : { displayQuantity, displayUnit }),
  })),
});
const count = (...steps: ReturnType<typeof step>[]) => stepQuantityProblems(LINES, steps).length;

describe("stepQuantityProblems", () => {
  it("godtar hele mengden, ingen mengde og deler som til sammen blir hele", () => {
    const gather = step("finn", [0, 6, "stk"], [1, 0.5, "ts"], [2]);
    expect(count(gather, step("kutt", [0]), step("stek", [0, 6, "stk"]))).toBe(0);
    // Sursøt fiskeform: 3 + 3 av 6 tomater, og 0,25 + 0,25 av ½ ts salt.
    expect(
      count(
        gather,
        step("lag", [0, 3, "stk"], [1, 0.25, "ts"]),
        step("topp", [0, 3, "stk"], [1, 0.25, "ts"]),
      ),
    ).toBe(0);
    // Tre tredeler av ½ ts, skrevet som 0,17.
    expect(
      count(step("a", [1, 0.17, "ts"]), step("b", [1, 0.17, "ts"]), step("c", [1, 0.17, "ts"])),
    ).toBe(0);
  });

  it("finner mengder som ikke går opp", () => {
    expect(count(step("lag", [0, 3, "stk"]))).toBe(1);
    expect(count(step("lag", [0, 4, "stk"]), step("topp", [0, 4, "stk"]))).toBe(1);
    expect(count(step("lag", [0, 12, "stk"]))).toBe(1);
    expect(count(step("lag", [1, 0.5, "ss"]))).toBe(1);
    expect(count(step("lag", [2, 1, "ts"]))).toBe(1);
    expect(count(step("lag", [7, 1, "ts"]))).toBe(1);
  });

  it("sier hva som er galt og hva som skal gjøres", () => {
    const [problem] = stepQuantityProblems(LINES, [step("lag", [0, 3, "stk"])], () => "Tomat");
    expect(problem).toContain(
      "Tomat: stegene oppgir 3 stk i «lag», men ingredienslinjen har 6 stk.",
    );
    expect(problem).toContain("Utelat mengden når steget bruker alt");
  });
});
