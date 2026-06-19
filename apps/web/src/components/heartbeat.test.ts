import { describe, expect, it } from "vitest";
import { BASE_THICKNESS, CYCLE_MS, PEAK_THICKNESS, PULSES_MS, thicknessAt } from "./heartbeat";

const PULSE_MS = PULSES_MS / 2; // én av de to pulsene

describe("thicknessAt (hjerteslag)", () => {
  it("starter og hviler på standardtykkelsen", () => {
    expect(thicknessAt(0)).toBeCloseTo(BASE_THICKNESS, 6);
    // Mellom de to pulsene faller tykkelsen tilbake til hvile.
    expect(thicknessAt(PULSE_MS)).toBeCloseTo(BASE_THICKNESS, 6);
    // Pausen (etter begge pulsene): konstant hvile.
    expect(thicknessAt(PULSES_MS + 30)).toBe(BASE_THICKNESS);
    expect(thicknessAt(CYCLE_MS - 1)).toBe(BASE_THICKNESS);
  });

  it("er periodisk med én syklus", () => {
    for (const ms of [13, 77, 149, 220, 460]) {
      expect(thicknessAt(ms)).toBeCloseTo(thicknessAt(ms + CYCLE_MS), 6);
    }
  });

  it("har to pulser som hver topper på 90 px, aldri over", () => {
    let peakFirst = 0;
    let peakSecond = 0;
    for (let ms = 0; ms < PULSE_MS; ms++) peakFirst = Math.max(peakFirst, thicknessAt(ms));
    for (let ms = PULSE_MS; ms < PULSES_MS; ms++) peakSecond = Math.max(peakSecond, thicknessAt(ms));
    expect(peakFirst).toBeGreaterThan(88);
    expect(peakFirst).toBeLessThanOrEqual(PEAK_THICKNESS + 1e-6);
    expect(peakSecond).toBeGreaterThan(88);
    expect(peakSecond).toBeLessThanOrEqual(PEAK_THICKNESS + 1e-6);
  });

  it("holder seg innenfor [50, 90] gjennom hele syklusen", () => {
    for (let ms = 0; ms <= CYCLE_MS; ms += 1) {
      const t = thicknessAt(ms);
      expect(t).toBeGreaterThanOrEqual(BASE_THICKNESS - 1e-6);
      expect(t).toBeLessThanOrEqual(PEAK_THICKNESS + 1e-6);
    }
  });
});
