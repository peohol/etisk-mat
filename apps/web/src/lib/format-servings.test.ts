import { describe, expect, it } from "vitest";
import { estimatedServingsNote, servingsLabel } from "./format-servings";

describe("servingsLabel (#674)", () => {
  it("viser alltid at et anslag er et anslag", () => {
    expect(servingsLabel(4, true)).toBe("ca. 4 porsjoner (anslått)");
    expect(servingsLabel(1, true)).toBe("ca. 1 porsjon (anslått)");
    expect(servingsLabel(4, false)).toBe("4 porsjoner");
    expect(servingsLabel(1, false)).toBe("1 porsjon");
  });

  it("forklarer hva tallene per porsjon bygger på", () => {
    expect(estimatedServingsNote(1)).toContain("vårt anslag: 1 porsjon.");
  });
});
