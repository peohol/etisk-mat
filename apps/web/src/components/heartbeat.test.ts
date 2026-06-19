import { describe, expect, it } from "vitest";
import { BASE_THICKNESS, CYCLE_MS, PEAK_THICKNESS, thicknessAt } from "./heartbeat";

describe("thicknessAt (hjerteslag)", () => {
  it("starter og hviler på standardtykkelsen", () => {
    expect(thicknessAt(0)).toBeCloseTo(BASE_THICKNESS, 6);
    // Mellom de to pulsene faller tykkelsen tilbake til hvile.
    expect(thicknessAt(250)).toBeCloseTo(BASE_THICKNESS, 6);
    // Pausen (500–1000 ms): konstant hvile.
    expect(thicknessAt(600)).toBe(BASE_THICKNESS);
    expect(thicknessAt(999)).toBe(BASE_THICKNESS);
  });

  it("er periodisk med ett sekund", () => {
    for (const ms of [37, 123, 248, 410, 765]) {
      expect(thicknessAt(ms)).toBeCloseTo(thicknessAt(ms + CYCLE_MS), 6);
    }
  });

  it("har to pulser som hver topper på 90 px, aldri over", () => {
    let peakFirst = 0;
    let peakSecond = 0;
    for (let ms = 0; ms < 250; ms++) peakFirst = Math.max(peakFirst, thicknessAt(ms));
    for (let ms = 250; ms < 500; ms++) peakSecond = Math.max(peakSecond, thicknessAt(ms));
    expect(peakFirst).toBeGreaterThan(88);
    expect(peakFirst).toBeLessThanOrEqual(PEAK_THICKNESS + 1e-6);
    expect(peakSecond).toBeGreaterThan(88);
    expect(peakSecond).toBeLessThanOrEqual(PEAK_THICKNESS + 1e-6);
  });

  it("holder seg innenfor [50, 90] gjennom hele syklusen", () => {
    for (let ms = 0; ms <= CYCLE_MS; ms += 2) {
      const t = thicknessAt(ms);
      expect(t).toBeGreaterThanOrEqual(BASE_THICKNESS - 1e-6);
      expect(t).toBeLessThanOrEqual(PEAK_THICKNESS + 1e-6);
    }
  });
});
