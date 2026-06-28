import { describe, expect, it } from "vitest";
import {
  CHANNELS,
  type CircleAnchorNoise,
  createCircleMotion,
  createOrganicMotion,
  type LogoParams,
} from "./organic-noise";

// Deterministisk PRNG så testene ikke flakser (produksjon bruker Math.random → ny hver gang).
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function run(seed: number, steps: number, dt = 1 / 60): LogoParams[] {
  const motion = createOrganicMotion(mulberry32(seed));
  const samples: LogoParams[] = [];
  for (let i = 0; i < steps; i++) samples.push(motion(dt));
  return samples;
}

const KEYS = ["thickness", "lineLength", "turnDiameter", "widthScale"] as const;

describe("createOrganicMotion", () => {
  it("starter nær standardverdiene", () => {
    const first = run(1, 1)[0];
    if (!first) throw new Error("ingen prøve");
    // Første steg er bare et lite utslag fra sentrum (mye mindre enn standardavviket).
    for (const key of KEYS) {
      expect(Math.abs(first[key] - CHANNELS[key].center)).toBeLessThan(CHANNELS[key].std);
    }
  });

  it("holder seg innenfor sikkerhetsgrensene", () => {
    for (const s of run(2, 6000)) {
      for (const key of KEYS) {
        expect(s[key]).toBeGreaterThanOrEqual(CHANNELS[key].min);
        expect(s[key]).toBeLessThanOrEqual(CHANNELS[key].max);
      }
    }
  });

  it("er gaussisk og sentrert: snittet nær standardverdien, med moderat spredning", () => {
    const samples = run(3, 8000);
    for (const key of KEYS) {
      const mean = samples.reduce((acc, s) => acc + s[key], 0) / samples.length;
      const std = Math.sqrt(
        samples.reduce((acc, s) => acc + (s[key] - mean) ** 2, 0) / samples.length,
      );
      // Mean-reverting mot sentrum.
      expect(Math.abs(mean - CHANNELS[key].center)).toBeLessThan(CHANNELS[key].std);
      // Merkbar, men moderat bevegelse (verken død eller ekstrem).
      expect(std).toBeGreaterThan(CHANNELS[key].std * 0.4);
      expect(std).toBeLessThan(CHANNELS[key].std * 1.8);
    }
  });

  it("gir myk bevegelse: små endringer per steg (ingen hakking)", () => {
    const samples = run(4, 3000);
    let maxJump = 0;
    for (let i = 1; i < samples.length; i++) {
      const cur = samples[i];
      const prev = samples[i - 1];
      if (!cur || !prev) continue;
      maxJump = Math.max(maxJump, Math.abs(cur.thickness - prev.thickness));
    }
    // Ved 60 fps skal linjetykkelsen aldri hoppe brått – mye mindre enn standardavviket (10).
    expect(maxJump).toBeLessThan(4);
  });

  it("gir nye bevegelser hver gang (ulik seed → ulik strøm)", () => {
    const a = run(11, 50);
    const b = run(22, 50);
    const differ = a.some((s, i) => {
      const other = b[i];
      return other ? Math.abs(s.thickness - other.thickness) > 1e-6 : false;
    });
    expect(differ).toBe(true);
  });
});

function runCircle(seed: number, steps: number, dt = 1 / 60): CircleAnchorNoise[][] {
  const motion = createCircleMotion(mulberry32(seed));
  const frames: CircleAnchorNoise[][] = [];
  for (let i = 0; i < steps; i++) frames.push(motion(dt));
  return frames;
}

describe("createCircleMotion", () => {
  it("gir fire ankre som beveger seg innenfor grensene", () => {
    for (const anchors of runCircle(7, 5000)) {
      expect(anchors).toHaveLength(4);
      for (const a of anchors) {
        expect(Math.abs(a.dx)).toBeLessThanOrEqual(0.25 + 1e-9);
        expect(Math.abs(a.dy)).toBeLessThanOrEqual(0.25 + 1e-9);
        expect(a.lenScale).toBeGreaterThanOrEqual(0.55);
        expect(a.lenScale).toBeLessThanOrEqual(1.45);
        expect(Math.abs(a.rot)).toBeLessThanOrEqual(0.5 + 1e-9);
      }
    }
  });

  it("ankrene beveger seg uavhengig (ikke i takt)", () => {
    const frames = runCircle(9, 300);
    const differ = frames.some((anchors) => {
      const a0 = anchors[0];
      const a1 = anchors[1];
      return a0 && a1 ? Math.abs(a0.dx - a1.dx) > 1e-6 : false;
    });
    expect(differ).toBe(true);
  });

  it("gir myk bevegelse: små endringer per steg", () => {
    const frames = runCircle(10, 3000);
    let maxJump = 0;
    for (let i = 1; i < frames.length; i++) {
      const cur = frames[i]?.[0];
      const prev = frames[i - 1]?.[0];
      if (!cur || !prev) continue;
      maxJump = Math.max(maxJump, Math.abs(cur.dx - prev.dx));
    }
    // dx er en brøkdel av radius; per-steg-endringen skal være liten (mye mindre enn std 0.09).
    expect(maxJump).toBeLessThan(0.03);
  });
});
