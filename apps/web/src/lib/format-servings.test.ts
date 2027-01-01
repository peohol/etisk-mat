import { describe, expect, it } from "vitest";
import type { Recipe, SourceServings } from "@etisk-mat/domain";
import { servingsContext, servingsInfo, servingsLabel, servingsNote } from "./format-servings";

describe("antall porsjoner for leseren (#674)", () => {
  it("viser alltid at et anslag er et anslag", () => {
    expect(servingsLabel({ servings: 4, servingsEstimated: true })).toBe(
      "ca. 4 porsjoner (anslått)",
    );
    expect(servingsLabel({ servings: 1, servingsEstimated: true })).toBe("ca. 1 porsjon (anslått)");
    expect(servingsLabel({ servings: 4, servingsEstimated: false })).toBe("4 porsjoner");
    expect(servingsLabel({ servings: 1, servingsEstimated: false })).toBe("1 porsjon");
  });

  it("viser hele intervallet kilden oppgir, og hva vi har regnet med", () => {
    const info = servingsInfo({ servings: 7, servingsRange: { min: 6, max: 8 } });
    expect(servingsLabel(info)).toBe("6–8 porsjoner");
    expect(servingsNote(info)).toContain("oppgir 6–8 porsjoner, og vi har regnet med 7.");
  });

  it("forklarer hva tallene per porsjon bygger på bare når kilden ikke oppgir ett antall", () => {
    expect(servingsNote({ servings: 4, servingsEstimated: true })).toContain("vi har anslått 4.");
    expect(servingsNote(servingsInfo({ servings: 4 }))).toBeNull();
  });
});

describe("kildens antall og det retten spises med", () => {
  const text = (servings: number, source: SourceServings, rest: Partial<Recipe> = {}) =>
    servingsContext(servingsInfo({ servings, portions: { source }, ...rest }));

  it("sier hva kilden oppgir bare når appen regner med noe annet", () => {
    expect(text(4, { servings: 2 })).toBe("Kilden oppgir 2 porsjoner.");
    expect(text(2, { servings: 1 })).toBe("Kilden oppgir 1 porsjon.");
    expect(text(2, { servings: 2 })).toBeNull();
    expect(text(4, { range: { min: 6, max: 8 } })).toBe("Kilden oppgir 6–8 porsjoner.");
    const range = { min: 6, max: 8 };
    expect(text(7, { range }, { servingsRange: range })).toBeNull();
    expect(text(4, {})).toBeNull();
  });

  it("blander ikke enheter med porsjoner", () => {
    const pancakes = { count: 14, countMin: 12, label: "pannekaker" };
    expect(text(2, { servings: 3, units: pancakes })).toBe(
      "Kilden oppgir 3 porsjoner (12–14 pannekaker).",
    );
    expect(text(4, { units: { count: 4, label: "laksefileter" } })).toBe(
      "Kilden oppgir 4 laksefileter.",
    );
    // Intervallet vises alt i forbeholdet om tallene.
    const slices = { count: 3, countMin: 2, label: "skiver" };
    expect(text(3, { units: slices }, { servingsRange: { min: 2, max: 3 } })).toBeNull();
  });

  it("foreslår tilbehør bare til en hovedrett som trenger det", () => {
    const dish = (completeFor: "middag"[], role: "hovedrett" | "forrett") =>
      servingsContext(
        servingsInfo({
          servings: 4,
          categories: { meals: ["middag"], servingRoles: [role], dishTypes: [] },
          portions: {
            source: { servings: 4 },
            completeFor,
            servedWith: [
              { side: "poteter", inSource: true },
              { side: "ris", inSource: false, alternative: true },
              { side: "kal", inSource: false },
            ],
          },
        }),
      );
    expect(dish([], "hovedrett")).toBe("Passer med poteter og revet kål.");
    expect(dish(["middag"], "hovedrett")).toBeNull();
    expect(dish([], "forrett")).toBeNull();
  });
});
