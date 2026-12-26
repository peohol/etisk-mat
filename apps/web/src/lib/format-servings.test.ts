import { describe, expect, it } from "vitest";
import { servingsInfo, servingsLabel, servingsNote } from "./format-servings";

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
