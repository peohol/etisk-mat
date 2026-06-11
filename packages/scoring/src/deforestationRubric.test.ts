import { describe, expect, it } from "vitest";
import { mapDeforestationRisk } from "./deforestationRubric";

describe("mapDeforestationRisk (deforestation-risk@0.1.0)", () => {
  it("gir lavere delskårverdi for høyere avskogingsrisiko", () => {
    const veryHigh = mapDeforestationRisk("very_high").value;
    const low = mapDeforestationRisk("low").value;
    expect(veryHigh).toBeLessThan(low);
    expect(veryHigh).toBeGreaterThanOrEqual(0);
    expect(low).toBeLessThanOrEqual(100);
  });

  it("er monotont fallende fra negligible til very_high", () => {
    const order = ["negligible", "low", "moderate", "high", "very_high"] as const;
    const values = order.map((r) => mapDeforestationRisk(r).value);
    for (let i = 1; i < values.length; i += 1) {
      expect(values[i]!).toBeLessThanOrEqual(values[i - 1]!);
    }
  });

  it("bærer versjon og begrunnelse", () => {
    const r = mapDeforestationRisk("very_high");
    expect(r.formulaVersion).toBe("deforestation-risk@0.1.0");
    expect(r.rationale.length).toBeGreaterThan(0);
  });
});
