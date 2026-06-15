import { describe, expect, it } from "vitest";
import { energyScaleFactor } from "./energy-scaling";

describe("energyScaleFactor", () => {
  it("returnerer 1 når målet ikke er satt", () => {
    expect(energyScaleFactor(null, 500)).toBe(1);
  });

  it("returnerer 1 når grunnlaget mangler", () => {
    expect(energyScaleFactor(600, null)).toBe(1);
  });

  it("halverer mengdene når målet er halvparten av grunnlaget", () => {
    expect(energyScaleFactor(250, 500)).toBeCloseTo(0.5, 12);
  });

  it("dobler mengdene når målet er det dobbelte av grunnlaget", () => {
    expect(energyScaleFactor(1000, 500)).toBeCloseTo(2, 12);
  });

  it("returnerer 1 for ugyldige eller ikke-positive tall", () => {
    expect(energyScaleFactor(0, 500)).toBe(1);
    expect(energyScaleFactor(-100, 500)).toBe(1);
    expect(energyScaleFactor(Number.NaN, 500)).toBe(1);
    expect(energyScaleFactor(600, 0)).toBe(1);
    expect(energyScaleFactor(600, Number.NaN)).toBe(1);
  });
});
