import { describe, expect, it } from "vitest";
import { computeFlee } from "./balloon-motion";

/**
 * `computeFlee`: ballongens flukt fra musepekeren. Ren funksjon, så retning, anti-hjørne og
 * nærhets-fart kan testes deterministisk (uavhengig av den tilfeldige driften).
 */
describe("computeFlee", () => {
  const W = 1000;
  const H = 800;
  const R = 50;
  const speed = (f: { vx: number; vy: number }) => Math.hypot(f.vx, f.vy);

  it("ingen peker → ikke flukt", () => {
    expect(computeFlee(500, 400, R, W, H, null).fleeing).toBe(false);
  });

  it("peker utenfor sonen → ikke flukt", () => {
    // Sonen er radius + 90 = 140 px; pekeren er 300 px unna.
    expect(computeFlee(500, 400, R, W, H, { x: 200, y: 400 }).fleeing).toBe(false);
  });

  it("peker til venstre → rømmer mot høyre", () => {
    const f = computeFlee(500, 400, R, W, H, { x: 470, y: 400 });
    expect(f.fleeing).toBe(true);
    expect(f.vx).toBeGreaterThan(0);
    expect(Math.abs(f.vy)).toBeLessThan(1e-6);
  });

  it("peker til høyre → rømmer mot venstre", () => {
    const f = computeFlee(500, 400, R, W, H, { x: 530, y: 400 });
    expect(f.fleeing).toBe(true);
    expect(f.vx).toBeLessThan(0);
  });

  it("anti-hjørne: presset inn i øvre venstre hjørne → rømmer mot midten (forbi pekeren)", () => {
    // Ballong i hjørnet (x=y=radius), peker rett innenfor mot midten. Bort-fra-peker peker inn i
    // begge veggene, så flukten skal i stedet gå mot skjermsenteret: ned og til høyre.
    const f = computeFlee(R, R, R, W, H, { x: 120, y: 120 });
    expect(f.fleeing).toBe(true);
    expect(f.vx).toBeGreaterThan(0);
    expect(f.vy).toBeGreaterThan(0);
  });

  it("raskere jo nærmere pekeren er", () => {
    const near = computeFlee(500, 400, R, W, H, { x: 495, y: 400 }); // 5 px unna
    const far = computeFlee(500, 400, R, W, H, { x: 365, y: 400 }); // ~135 px (så vidt innenfor)
    expect(near.fleeing && far.fleeing).toBe(true);
    expect(speed(near)).toBeGreaterThan(speed(far));
  });

  it("peker oppå senteret → flukt med endelig (ikke-NaN) fart", () => {
    const f = computeFlee(500, 400, R, W, H, { x: 500, y: 400 });
    expect(f.fleeing).toBe(true);
    expect(Number.isFinite(f.vx) && Number.isFinite(f.vy)).toBe(true);
    expect(speed(f)).toBeGreaterThan(0);
  });
});
