/* Hjerteslag-kurve for lasteindikatorens linjetykkelse.
 *
 * Ren, testbar logikk uten DOM. Mønsteret etterligner et hjerteslag: to pulser ("dunk-dunk")
 * som kommer rett etter hverandre og til sammen varer 300 ms, etterfulgt av en 300 ms pause –
 * altså én syklus på 600 ms. Tykkelsen går fra 50 px (logo-appens standardinnstilling) og
 * topper på 90 px på hver puls. Selve opp-/nedgangen formes av kubiske bézier-kurver.
 */

export const BASE_THICKNESS = 50;
export const PEAK_THICKNESS = 90;
export const CYCLE_MS = 600;
export const PULSES_MS = 300; // de to pulsene ("dunk-dunk") til sammen

const PULSE_MS = PULSES_MS / 2; // 150 ms per puls
const RISE_FRACTION = 0.36; // andelen av en puls brukt på den raske oppgangen ("dunk")

/** Kubisk bézier-lettelse (samme matematikk som CSS' `cubic-bezier`), løst med Newton-Raphson. */
function cubicBezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
  const sampleDerivativeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;

  const solveT = (x: number): number => {
    // Newton-Raphson; faller tilbake til halvering hvis den ikke konvergerer.
    let t = x;
    for (let i = 0; i < 8; i++) {
      const error = sampleX(t) - x;
      if (Math.abs(error) < 1e-6) return t;
      const derivative = sampleDerivativeX(t);
      if (Math.abs(derivative) < 1e-6) break;
      t -= error / derivative;
    }
    let lo = 0;
    let hi = 1;
    t = x;
    // Fast antall halveringer garanterer terminering (~1e-9 presisjon etter 30 steg) – viktig
    // siden dette kjøres hver frame i en requestAnimationFrame-løkke.
    for (let i = 0; i < 30; i++) {
      const value = sampleX(t);
      if (Math.abs(value - x) < 1e-6) break;
      if (value < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return t;
  };

  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    return sampleY(solveT(x));
  };
}

// Rask oppgang, litt seigere tilbakegang – formen på ett enkelt «dunk».
const riseEase = cubicBezier(0.2, 0, 0.3, 1);
const fallEase = cubicBezier(0.5, 0, 0.7, 1);

/** Envelope for én puls: 0 → 1 → 0 over normalisert tid `p` ∈ [0, 1]. */
function pulseEnvelope(p: number): number {
  if (p <= 0 || p >= 1) return 0;
  if (p < RISE_FRACTION) return riseEase(p / RISE_FRACTION);
  return 1 - fallEase((p - RISE_FRACTION) / (1 - RISE_FRACTION));
}

/** Linjetykkelsen (px) ved gitt forløpt tid. Periodisk med ett sekund. */
export function thicknessAt(elapsedMs: number): number {
  const phase = ((elapsedMs % CYCLE_MS) + CYCLE_MS) % CYCLE_MS;
  if (phase >= PULSES_MS) return BASE_THICKNESS; // pausen mellom hjerteslagene
  const local = (phase % PULSE_MS) / PULSE_MS; // posisjon i den gjeldende pulsen
  return BASE_THICKNESS + (PEAK_THICKNESS - BASE_THICKNESS) * pulseEnvelope(local);
}
