import { blur, gaussian, randomFrom, subSeed, wrap } from "./noise";

/* Filmkorn. En film er dekket av små korn som blir mørke der lyset treffer. Tonen kommer av hvor tett kornene ligger, så
   kornet ser ulikt ut i lyse, middels og mørke flater. Det gjøres på samme måte her: korn drysses ut ett og ett, og hver
   gang flaten er blitt litt mørkere, tas det et avtrykk. Bildet henter så kornet fra avtrykket som passer til tonen. */

export type FilmId = "finkornet" | "fargefilm" | "solv";

export interface FilmOptions {
  /** Hvor mye kornet synes. */
  strength: number;
  /** Kornets radius i CSS-piksler. */
  radius: number;
  /** Hvor mye kornene samler seg i klumper, fra 0 til 1. */
  clump: number;
  /** Hvor kornet synes mest: −1 er i mørke flater, 0 er likt, 1 er i lyse. */
  tonal: number;
  /** Hvor mye kornet varierer i farge, fra 0 til 1. */
  chroma: number;
  /** Hvor mye kornet holdes unna streker og kanter, fra 0 til 1. */
  protect: number;
  seed: number;
}

const LEVELS = 12;
/** Avtrykk av dekningen ved jevnt økende mørke, som avvik fra snittet. Hver flis går rundt. */
export interface GrainStack {
  size: number;
  levels: readonly Float32Array[];
}

/** Hvor mange delpunkter hver piksel har på hver side, så kornene får myke kanter. */
const FINE = 3;

export function grainStack(
  size: number,
  { radius, clump, seed }: { radius: number; clump: number; seed: number },
): GrainStack {
  const side = size * FINE;
  const covered = new Uint8Array(side * side);
  const random = randomFrom(seed);
  const levels: Float32Array[] = [];
  let count = 0;
  let parentX = 0;
  let parentY = 0;
  const spread = radius * FINE * 2.6;
  for (let level = 0; level < LEVELS; level += 1) {
    const target = ((level + 0.5) / LEVELS) * covered.length;
    while (count < target) {
      if (random() >= clump * 0.8) {
        parentX = random() * side;
        parentY = random() * side;
      }
      const cx = parentX + gaussian(random) * spread * clump;
      const cy = parentY + gaussian(random) * spread * clump;
      // Kornene har ulik størrelse, med noen få store.
      const r = Math.max(0.6, radius * FINE * Math.exp(gaussian(random) * 0.32));
      const reach = Math.ceil(r);
      for (let dy = -reach; dy <= reach; dy += 1) {
        for (let dx = -reach; dx <= reach; dx += 1) {
          if (dx * dx + dy * dy > r * r) continue;
          const at = wrap(Math.floor(cy) + dy, side) * side + wrap(Math.floor(cx) + dx, side);
          if (covered[at] === 0) {
            covered[at] = 1;
            count += 1;
          }
        }
      }
    }
    levels.push(blur(snapshot(covered, size, count / covered.length), size, 0.45));
  }
  return { size, levels };
}

function snapshot(covered: Uint8Array, size: number, mean: number): Float32Array {
  const side = size * FINE;
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let sum = 0;
      for (let dy = 0; dy < FINE; dy += 1) {
        const row = (y * FINE + dy) * side + x * FINE;
        for (let dx = 0; dx < FINE; dx += 1) sum += covered[row + dx]!;
      }
      out[y * size + x] = sum / (FINE * FINE) - mean;
    }
  }
  return out;
}

/** Kornet for en piksel med denne lysheten (0 til 1), glidende mellom to avtrykk. */
function sample({ size, levels }: GrainStack, x: number, y: number, light: number): number {
  const at = (y % size) * size + (x % size);
  const place = Math.min(LEVELS - 1, Math.max(0, (1 - light) * LEVELS - 0.5));
  const low = Math.floor(place);
  const high = Math.min(LEVELS - 1, low + 1);
  const part = place - low;
  return levels[low]![at]! * (1 - part) + levels[high]![at]! * part;
}

/** Hvor mye korn denne tonen får. Helt hvitt og helt svart har nesten ikke noe. */
const toneCurve = (light: number, tonal: number) =>
  (0.1 + 0.9 * Math.min(1, 5.2 * light * (1 - light))) *
  Math.max(0.12, 1 + tonal * (light - 0.55) * 1.8);

/**
 * Lager et gjennomsiktig lag med korn for en tegning. Laget legges oppå den skarpe tegningen, så linjene er like skarpe som
 * før. `source` er tegningen i samme størrelse.
 */
export function filmOverlay(
  source: Uint8ClampedArray,
  width: number,
  height: number,
  density: number,
  options: FilmOptions,
): Uint8ClampedArray<ArrayBuffer> {
  const { strength, chroma, protect, tonal, clump, seed } = options;
  const radius = options.radius * density;
  // De tre fargelagene i filmen har hvert sitt korn. Tre utsnitt av samme flis er nok.
  const stack = grainStack(256, { radius, clump, seed: subSeed(seed, 1) });
  const shift = [
    [0, 0],
    [97, 151],
    [173, 61],
  ] as const;
  const out = new Uint8ClampedArray(width * height * 4);
  const light = new Float32Array(width * height);
  for (let i = 0; i < light.length; i += 1) {
    const at = i * 4;
    light[i] = (0.299 * source[at]! + 0.587 * source[at + 1]! + 0.114 * source[at + 2]!) / 255;
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      const at = i * 4;
      const solid = source[at + 3]! / 255;
      if (solid < 0.02) continue;
      const tone = light[i]!;
      const left = light[x > 0 ? i - 1 : i]!;
      const right = light[x < width - 1 ? i + 1 : i]!;
      const up = light[y > 0 ? i - width : i]!;
      const down = light[y < height - 1 ? i + width : i]!;
      const edge = Math.min(1, (Math.abs(right - left) + Math.abs(down - up)) * 3);
      // Blekkstrekene er de mørkeste flatene. De skal være rolige, så kornet dempes der også.
      const ink = Math.min(1, Math.max(0, (0.36 - tone) / 0.18));
      const calm = (1 - edge * protect) * (1 - ink * protect * 0.65);
      const amount = strength * 34 * toneCurve(tone, tonal) * calm * solid * solid;
      const shared = sample(stack, x, y, tone);
      let alpha = 0;
      const delta = [0, 0, 0];
      for (let c = 0; c < 3; c += 1) {
        const base = source[at + c]!;
        const own = sample(stack, x + shift[c]![0], y + shift[c]![1], base / 255);
        const wanted = base - (shared * (1 - chroma) + own * chroma) * amount;
        const difference = Math.min(255, Math.max(0, wanted)) - base;
        delta[c] = difference;
        const room = difference < 0 ? base : 255 - base;
        alpha = Math.max(alpha, Math.abs(difference) / (room || 1));
      }
      if (alpha <= 0) continue;
      for (let c = 0; c < 3; c += 1) out[at + c] = source[at + c]! + delta[c]! / alpha;
      out[at + 3] = Math.round(alpha * 255);
    }
  }
  return out;
}
