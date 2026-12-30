/* Støy og tilfeldighet for teksturene. Alt er styrt av et frø, og alt går rundt: høyre kant passer mot venstre, og
   bunnen mot toppen, så en flis kan gjentas uten synlig skjøt. Ingen avhengighet til nettleseren. */

/** Fast rekke av tilfeldige tall fra 0 til 1 (mulberry32). */
export function randomFrom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** Eget frø for hvert lag, så to lag aldri får samme mønster. */
export const subSeed = (seed: number, layer: number): number =>
  Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(layer + 1, 0x85ebca6b);

/** Normalfordelt tall. */
export const gaussian = (random: () => number): number =>
  Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

/** Tall mellom 0 og 1 for et punkt i et rutenett. */
export function hash(x: number, y: number, seed: number): number {
  let mixed = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ seed;
  mixed = Math.imul(mixed ^ (mixed >>> 15), 0x2c1b3c6d);
  mixed = Math.imul(mixed ^ (mixed >>> 12), 0x297a2d39);
  return ((mixed ^ (mixed >>> 15)) >>> 0) / 4294967296;
}

export const wrap = (value: number, size: number): number => ((value % size) + size) % size;

/** Myk, usammenhengende støy (Perlin) med et helt antall ruter i flisen. Omtrent −1 til 1. */
export function smoothNoise(size: number, cellsX: number, cellsY: number, seed: number) {
  const out = new Float32Array(size * size);
  const gradients = new Float32Array(cellsX * cellsY * 2);
  const random = randomFrom(seed);
  for (let i = 0; i < gradients.length; i += 2) {
    const angle = random() * Math.PI * 2;
    gradients[i] = Math.cos(angle);
    gradients[i + 1] = Math.sin(angle);
  }
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const columns = Array.from({ length: size }, (_, x) => {
    const at = (x / size) * cellsX;
    const cell = Math.floor(at);
    return { left: cell, right: (cell + 1) % cellsX, part: at - cell, ease: fade(at - cell) };
  });
  for (let y = 0; y < size; y += 1) {
    const at = (y / size) * cellsY;
    const top = Math.floor(at);
    const bottom = (top + 1) % cellsY;
    const part = at - top;
    const ease = fade(part);
    for (let x = 0; x < size; x += 1) {
      const column = columns[x]!;
      const a = (top * cellsX + column.left) * 2;
      const b = (top * cellsX + column.right) * 2;
      const c = (bottom * cellsX + column.left) * 2;
      const d = (bottom * cellsX + column.right) * 2;
      const near = column.part;
      const far = near - 1;
      const north =
        (gradients[a]! * near + gradients[a + 1]! * part) * (1 - column.ease) +
        (gradients[b]! * far + gradients[b + 1]! * part) * column.ease;
      const south =
        (gradients[c]! * near + gradients[c + 1]! * (part - 1)) * (1 - column.ease) +
        (gradients[d]! * far + gradients[d + 1]! * (part - 1)) * column.ease;
      out[y * size + x] = (north * (1 - ease) + south * ease) * 1.6;
    }
  }
  return out;
}

/** Flere lag støy oppå hverandre, der hvert lag er dobbelt så fint og svakere. */
export function layeredNoise(
  size: number,
  cellsX: number,
  cellsY: number,
  octaves: number,
  seed: number,
  falloff = 0.5,
) {
  const out = new Float32Array(size * size);
  let weight = 1;
  let total = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    const cells = 2 ** octave;
    if (Math.max(cellsX, cellsY) * cells * 2 > size) break;
    const layer = smoothNoise(size, cellsX * cells, cellsY * cells, subSeed(seed, octave));
    for (let i = 0; i < out.length; i += 1) out[i] = out[i]! + layer[i]! * weight;
    total += weight * weight;
    weight *= falloff;
  }
  const scale = 1 / Math.sqrt(total || 1);
  for (let i = 0; i < out.length; i += 1) out[i] = out[i]! * scale;
  return out;
}

/** Uskarphet som går rundt kantene. `sigma` er i piksler. */
export function blur(source: Float32Array, size: number, sigma: number): Float32Array {
  if (sigma < 0.3) return source;
  if (sigma > 2.2) return wideBlur(source, size, sigma);
  const reach = Math.max(1, Math.ceil(sigma * 2.6));
  const kernel = Array.from({ length: reach * 2 + 1 }, (_, i) =>
    Math.exp(-((i - reach) ** 2) / (2 * sigma * sigma)),
  );
  const sum = kernel.reduce((total, value) => total + value, 0);
  const weights = Float32Array.from(kernel, (value) => value / sum);
  const pass = (input: Float32Array, stepAcross: number, stepAlong: number) => {
    const out = new Float32Array(input.length);
    const line = new Float32Array(size + reach * 2);
    for (let row = 0; row < size; row += 1) {
      const start = row * stepAcross;
      for (let i = 0; i < line.length; i += 1) {
        line[i] = input[start + wrap(i - reach, size) * stepAlong]!;
      }
      for (let i = 0; i < size; i += 1) {
        let value = 0;
        for (let k = 0; k < weights.length; k += 1) value += line[i + k]! * weights[k]!;
        out[start + i * stepAlong] = value;
      }
    }
    return out;
  };
  return pass(pass(source, size, 1), 1, size);
}

/** Som `blur`, men med tre glidende snitt etter hverandre. Tar like lang tid uansett hvor bred uskarpheten er. */
function wideBlur(source: Float32Array, size: number, sigma: number): Float32Array {
  const reach = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2));
  const share = 1 / (reach * 2 + 1);
  let from = source;
  for (let round = 0; round < 3; round += 1) {
    for (const [across, along] of [
      [size, 1],
      [1, size],
    ] as const) {
      const out = new Float32Array(from.length);
      for (let row = 0; row < size; row += 1) {
        const start = row * across;
        let sum = 0;
        for (let i = -reach; i <= reach; i += 1) sum += from[start + wrap(i, size) * along]!;
        for (let i = 0; i < size; i += 1) {
          out[start + i * along] = sum * share;
          const enters = i + reach + 1;
          const leaves = i - reach;
          sum +=
            from[start + (enters < size ? enters : wrap(enters, size)) * along]! -
            from[start + (leaves >= 0 ? leaves : wrap(leaves, size)) * along]!;
        }
      }
      from = out;
    }
  }
  return from;
}

/** Gir feltet snitt 0 og standardavvik 1. */
export function normalized(field: Float32Array): Float32Array {
  let sum = 0;
  let squares = 0;
  for (const value of field) {
    sum += value;
    squares += value * value;
  }
  const mean = sum / field.length;
  const deviation = Math.sqrt(Math.max(1e-12, squares / field.length - mean * mean));
  return field.map((value) => (value - mean) / deviation);
}

/** Korn uten rutenett: hvit støy, myket til ønsket størrelse, uten de store svingningene. */
export function grain(size: number, sigma: number, seed: number, coarse = 3): Float32Array {
  const random = randomFrom(seed);
  const white = Float32Array.from({ length: size * size }, () => gaussian(random));
  const fine = blur(white, size, sigma);
  const wide = blur(white, size, Math.max(0.8, sigma) * coarse);
  return normalized(fine.map((value, i) => value - wide[i]!));
}

export interface Cells {
  /** Avstanden til nærmeste kjerne, i ruter. */
  near: Float32Array;
  /** Hvor langt det er til grensen mot naboen, i ruter. */
  border: Float32Array;
  /** Et fast tall mellom 0 og 1 for hver celle. */
  id: Float32Array;
}
/** Uregelmessige celler (Worley/Voronoi), som korn i sandstein og krystaller i granitt. */
export function cells(size: number, count: number, seed: number, jitter = 0.95): Cells {
  const near = new Float32Array(size * size);
  const border = new Float32Array(size * size);
  const id = new Float32Array(size * size);
  const px = new Float32Array(count * count);
  const py = new Float32Array(count * count);
  const own = new Float32Array(count * count);
  for (let y = 0; y < count; y += 1) {
    for (let x = 0; x < count; x += 1) {
      const i = y * count + x;
      px[i] = 0.5 + (hash(x, y, seed) - 0.5) * jitter;
      py[i] = 0.5 + (hash(x, y, seed ^ 0x51ed27) - 0.5) * jitter;
      own[i] = hash(x, y, seed ^ 0x2f6e2b1);
    }
  }
  const step = count / size;
  for (let y = 0; y < size; y += 1) {
    const fy = y * step;
    const cy = Math.floor(fy);
    for (let x = 0; x < size; x += 1) {
      const fx = x * step;
      const cx = Math.floor(fx);
      let first = 9;
      let second = 9;
      let chosen = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        const gy = (cy + dy + count) % count;
        for (let dx = -1; dx <= 1; dx += 1) {
          const cell = gy * count + ((cx + dx + count) % count);
          const ax = cx + dx + px[cell]! - fx;
          const ay = cy + dy + py[cell]! - fy;
          const distance = ax * ax + ay * ay;
          if (distance < first) {
            second = first;
            first = distance;
            chosen = cell;
          } else if (distance < second) second = distance;
        }
      }
      const i = y * size + x;
      near[i] = Math.sqrt(first);
      border[i] = Math.sqrt(second) - near[i]!;
      id[i] = own[chosen]!;
    }
  }
  return { near, border, id };
}
