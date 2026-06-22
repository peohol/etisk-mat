import { describe, expect, it } from "vitest";
import { computeFlee } from "./balloon-motion";

/**
 * `computeFlee`: RETNINGEN for ballongens flukt fra musepekeren (kraften/tregheten påføres i selve
 * bevegelsessløyfa). Ren funksjon, så retning, anti-hjørne og nærhet kan testes deterministisk.
 */
describe("computeFlee", () => {
  const W = 1000;
  const H = 800;
  const R = 50;
  // Sonen er radius + FLEE_MARGIN = 50 + 120 = 170 px.

  it("ingen peker → ikke flukt", () => {
    expect(computeFlee(500, 400, R, W, H, null).fleeing).toBe(false);
  });

  it("peker utenfor sonen → ikke flukt", () => {
    expect(computeFlee(500, 400, R, W, H, { x: 200, y: 400 }).fleeing).toBe(false);
  });

  it("peker til venstre → rømmer mot høyre (enhetsretning)", () => {
    const f = computeFlee(500, 400, R, W, H, { x: 460, y: 400 });
    expect(f.fleeing).toBe(true);
    expect(f.cornered).toBe(false);
    expect(f.dirX).toBeGreaterThan(0);
    expect(Math.abs(f.dirY)).toBeLessThan(1e-6);
    expect(Math.hypot(f.dirX, f.dirY)).toBeCloseTo(1, 6);
  });

  it("peker til høyre → rømmer mot venstre", () => {
    const f = computeFlee(500, 400, R, W, H, { x: 540, y: 400 });
    expect(f.fleeing).toBe(true);
    expect(f.dirX).toBeLessThan(0);
  });

  it("anti-hjørne: presset inn i øvre venstre hjørne → cornered, retning mot midten (forbi pekeren)", () => {
    // Ballong i hjørnet (x=y=radius), peker rett innenfor mot midten. Bort-fra-peker peker inn i
    // begge veggene, så retningen skal i stedet gå mot skjermsenteret: ned og til høyre.
    const f = computeFlee(R, R, R, W, H, { x: 120, y: 120 });
    expect(f.fleeing).toBe(true);
    expect(f.cornered).toBe(true);
    expect(f.dirX).toBeGreaterThan(0);
    expect(f.dirY).toBeGreaterThan(0);
  });

  it("nærhet er høyere jo nærmere pekeren er", () => {
    const near = computeFlee(500, 400, R, W, H, { x: 495, y: 400 }); // 5 px unna
    const far = computeFlee(500, 400, R, W, H, { x: 340, y: 400 }); // 160 px (så vidt innenfor 170)
    expect(near.fleeing && far.fleeing).toBe(true);
    expect(near.closeness).toBeGreaterThan(far.closeness);
  });

  it("peker oppå senteret → flukt med endelig (ikke-NaN) enhetsretning", () => {
    const f = computeFlee(500, 400, R, W, H, { x: 500, y: 400 });
    expect(f.fleeing).toBe(true);
    expect(Number.isFinite(f.dirX) && Number.isFinite(f.dirY)).toBe(true);
    expect(Math.hypot(f.dirX, f.dirY)).toBeGreaterThan(0);
  });
});
