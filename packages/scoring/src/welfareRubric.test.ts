import { describe, expect, it } from "vitest";
import { mapFishWelfareRubric, mortalityToHealthSubscore } from "./welfareRubric";

describe("welfare-rubric@0.1.0 (oppdrettsfisk: rådata → wq_*)", () => {
  it("dødelighetskurven treffer de vedtatte knekkpunktene", () => {
    expect(mortalityToHealthSubscore(5)).toBe(70);
    expect(mortalityToHealthSubscore(10)).toBe(45);
    expect(mortalityToHealthSubscore(15)).toBe(25);
    expect(mortalityToHealthSubscore(20)).toBe(10);
  });

  it("clamper utenfor endepunktene (≤5 → 70, ≥20 → 10)", () => {
    expect(mortalityToHealthSubscore(0)).toBe(70);
    expect(mortalityToHealthSubscore(3)).toBe(70);
    expect(mortalityToHealthSubscore(25)).toBe(10);
    expect(mortalityToHealthSubscore(-2)).toBe(70);
  });

  it("interpolerer lineært mellom knekkpunktene (14,2 % → 28,2)", () => {
    // Mellom (10,45) og (15,25): 45 + (14.2−10)·(−4) = 28.2.
    expect(mortalityToHealthSubscore(14.2)).toBeCloseTo(28.2, 5);
  });

  it("produserer alle fem wq_*-delskårer med versjon og begrunnelser", () => {
    const result = mapFishWelfareRubric({ seaPhaseMortalityPct: 14.2 });
    expect(result.formulaVersion).toBe("welfare-rubric@0.1.0");
    const units = result.subscores.map((s) => s.unit).sort();
    expect(units).toEqual([
      "wq_behaviour",
      "wq_environment",
      "wq_feeding",
      "wq_health",
      "wq_slaughter",
    ]);
    for (const s of result.subscores) {
      expect(s.value).toBeGreaterThanOrEqual(0);
      expect(s.value).toBeLessThanOrEqual(100);
      expect(s.rationale.length).toBeGreaterThan(0);
    }
    const health = result.subscores.find((s) => s.unit === "wq_health");
    expect(health!.value).toBeCloseTo(28.2, 5);
    // Default føre-var: stressende avlusing antatt → slakt 55 − 10 = 45.
    expect(result.subscores.find((s) => s.unit === "wq_slaughter")!.value).toBe(45);
  });

  it("uten dokumentert stressende avlusing er wq_slaughter høyere (55)", () => {
    const result = mapFishWelfareRubric({ seaPhaseMortalityPct: 14.2, stressfulDelousing: false });
    expect(result.subscores.find((s) => s.unit === "wq_slaughter")!.value).toBe(55);
  });
});
