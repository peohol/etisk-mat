import { randomFrom, subSeed, wrap } from "./noise";

/* En overflate under arbeid. Lagene legges på som forskjeller fra grunnfargen, i vanlige fargenivåer (0–255), og relieffet
   som en høyde. Til slutt blir alt en gjennomsiktig flis. Grunnfargen kommer fra siden, så farge og tekstur er atskilt. */

export type Rgb = readonly [number, number, number];
/** Fargetone som legges oppå en lyshetsforskjell. */
export type Tint = Rgb;
export const NEUTRAL: Tint = [0, 0, 0];

export interface Light {
  /** Hvor lyset kommer fra, i grader med klokka. 0 er ovenfra, 90 er fra høyre. */
  angle: number;
}

export interface Tile {
  /** Piksler på hver side. */
  size: number;
  data: Uint8ClampedArray<ArrayBuffer>;
  /** Snittfargen når flisen ligger på grunnfargen. Brukes når teksturen er slått av, så lysheten ikke hopper. */
  mean: Rgb;
  /** Mørkeste og lyseste prosent av flaten, til kontrastmåling. */
  darkest: Rgb;
  lightest: Rgb;
}

export const luminance = ([r, g, b]: Rgb): number => {
  const linear = (value: number) => {
    const share = value / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
};
export const isDark = (color: Rgb): boolean => luminance(color) < 0.18;

export interface StampOptions {
  /** Endring i lyshet i midten. */
  value: number;
  tint?: Tint;
  /** Endring i høyde i midten, i piksler på skjermen. */
  height?: number;
  /** Hvor avlangt merket er, og hvilken vei det ligger. */
  stretch?: number;
  angle?: number;
  /** Hvor ujevn kanten er, fra 0 til 1. */
  rough?: number;
  /** Hvor bred den myke kanten er, i andel av radien. */
  soft?: number;
}

export class Surface {
  readonly r: Float32Array;
  readonly g: Float32Array;
  readonly b: Float32Array;
  readonly height: Float32Array;
  readonly size: number;
  /** Piksler per CSS-piksel. */
  readonly scale: number;
  readonly seed: number;

  constructor(size: number, scale: number, seed: number) {
    this.size = size;
    this.scale = scale;
    this.seed = seed;
    const count = size * size;
    this.r = new Float32Array(count);
    this.g = new Float32Array(count);
    this.b = new Float32Array(count);
    this.height = new Float32Array(count);
  }

  /** Flisens side i CSS-piksler. */
  get span(): number {
    return this.size / this.scale;
  }
  random(layer: number) {
    return randomFrom(subSeed(this.seed, layer));
  }
  layerSeed(layer: number) {
    return subSeed(this.seed, layer);
  }

  add(index: number, value: number, tint: Tint = NEUTRAL, amount = 1): void {
    this.r[index] = this.r[index]! + value + tint[0] * amount;
    this.g[index] = this.g[index]! + value + tint[1] * amount;
    this.b[index] = this.b[index]! + value + tint[2] * amount;
  }

  /** Legger et helt felt på flaten. */
  addField(field: Float32Array, amount: number, tint: Tint = NEUTRAL): void {
    if (amount === 0) return;
    for (let i = 0; i < field.length; i += 1) this.add(i, field[i]! * amount, tint, field[i]!);
  }
  raise(field: Float32Array, amount: number): void {
    if (amount === 0) return;
    for (let i = 0; i < field.length; i += 1) {
      this.height[i] = this.height[i]! + field[i]! * amount;
    }
  }

  /** Et lite, uregelmessig merke, som et mineralkorn eller en pore. Mål i CSS-piksler. */
  stamp(x: number, y: number, radius: number, options: StampOptions, random: () => number): void {
    const { value, tint = NEUTRAL, height = 0, stretch = 1, angle = 0, rough = 0 } = options;
    const pixels = radius * this.scale;
    const cx = x * this.scale;
    const cy = y * this.scale;
    const reach = Math.ceil(pixels * Math.max(stretch, 1) * (1 + rough) + 1.5);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const soft = Math.max(options.soft ?? 0.35, 0.7 / Math.max(pixels, 0.35));
    const wobble = [random() * 6.28, random() * 6.28, random() * 6.28];
    // Et merke mindre enn en piksel gjøres svakere i stedet for større.
    const cover = Math.min(1, (pixels / 0.6) ** 2);
    for (let dy = -reach; dy <= reach; dy += 1) {
      for (let dx = -reach; dx <= reach; dx += 1) {
        const px = Math.floor(cx) + dx;
        const py = Math.floor(cy) + dy;
        const ox = px + 0.5 - cx;
        const oy = py + 0.5 - cy;
        const along = (ox * cos + oy * sin) / stretch;
        const across = -ox * sin + oy * cos;
        let edge = Math.max(pixels, 0.6);
        if (rough > 0) {
          const turn = Math.atan2(across, along);
          edge *=
            1 +
            rough *
              (0.5 * Math.sin(2 * turn + wobble[0]!) +
                0.32 * Math.sin(3 * turn + wobble[1]!) +
                0.22 * Math.sin(5 * turn + wobble[2]!));
        }
        const distance = Math.sqrt(along * along + across * across) / edge;
        const amount = Math.min(1, Math.max(0, (1 + soft / 2 - distance) / soft)) * cover;
        if (amount <= 0) continue;
        const index = wrap(py, this.size) * this.size + wrap(px, this.size);
        this.add(index, value * amount, tint, amount);
        if (height !== 0) {
          const dome = Math.max(0, 1 - distance * distance);
          this.height[index] = this.height[index]! + height * dome;
        }
      }
    }
  }

  /** En fiber: en myk, buet strek med varierende tykkelse. Mål i CSS-piksler. */
  fibre(
    path: readonly (readonly [number, number])[],
    width: number,
    value: number,
    options: { tint?: Tint; height?: number } = {},
  ): void {
    const { tint = NEUTRAL, height = 0 } = options;
    const steps = path.length - 1;
    // Hver piksel tar bare den sterkeste verdien, så fiberen ikke blir flekkete der punktene ligger tett.
    const strongest = new Map<number, number>();
    for (let i = 0; i <= steps; i += 1) {
      const [x, y] = path[i]!;
      const along = i / steps;
      // Tynnere mot endene.
      const taper = Math.min(1, along * 7, (1 - along) * 7);
      const radius = Math.max(0.5, (width * this.scale * (0.45 + 0.55 * taper)) / 2);
      const cover = Math.min(1, (width * this.scale) / 1.1) * (0.35 + 0.65 * taper);
      const cx = x * this.scale;
      const cy = y * this.scale;
      const reach = Math.ceil(radius + 1);
      for (let dy = -reach; dy <= reach; dy += 1) {
        for (let dx = -reach; dx <= reach; dx += 1) {
          const px = Math.floor(cx) + dx;
          const py = Math.floor(cy) + dy;
          const distance = Math.hypot(px + 0.5 - cx, py + 0.5 - cy);
          const amount = Math.min(1, Math.max(0, radius + 0.5 - distance)) * cover;
          if (amount <= 0) continue;
          const index = wrap(py, this.size) * this.size + wrap(px, this.size);
          if (amount > (strongest.get(index) ?? 0)) strongest.set(index, amount);
        }
      }
    }
    for (const [index, amount] of strongest) {
      this.add(index, value * amount, tint, amount);
      if (height !== 0) this.height[index] = this.height[index]! + height * amount;
    }
  }

  /** Lys fra siden på relieffet. Flater som vender mot lyset, blir lysere. */
  private shade(light: Light, relief: number): Float32Array {
    const { size, height, scale } = this;
    const out = new Float32Array(height.length);
    if (relief === 0) return out;
    const turn = (light.angle * Math.PI) / 180;
    const towardX = Math.sin(turn);
    const towardY = -Math.cos(turn);
    for (let y = 0; y < size; y += 1) {
      const up = ((y + size - 1) % size) * size;
      const down = ((y + 1) % size) * size;
      const row = y * size;
      for (let x = 0; x < size; x += 1) {
        const left = (x + size - 1) % size;
        const right = (x + 1) % size;
        const slopeX = (height[row + right]! - height[row + left]!) * 0.5 * scale;
        const slopeY = (height[down + x]! - height[up + x]!) * 0.5 * scale;
        // Myk grense, så enkelte bratte kanter ikke blir hvite eller svarte.
        out[row + x] = Math.tanh(-(slopeX * towardX + slopeY * towardY) * 1.4) * relief;
      }
    }
    return out;
  }

  /**
   * Gjør overflaten om til en gjennomsiktig flis for denne grunnfargen. `strength` er styrken på alt, og `relief` er hvor
   * mange fargenivåer lys og skygge kan utgjøre.
   */
  render(
    base: Rgb,
    { strength, relief, light }: { strength: number; relief: number; light: Light },
  ): Tile {
    const { size, r, g, b } = this;
    const shade = this.shade(light, relief);
    const data = new Uint8ClampedArray(size * size * 4);
    const random = this.random(99);
    const sum = [0, 0, 0];
    const histogram = new Uint32Array(256);
    const channels = [r, g, b] as const;
    const delta = [0, 0, 0];
    const result = [0, 0, 0];
    // På mørke flater er samme fargeforskjell mye tydeligere, så den dempes.
    const hue = isDark(base) ? 0.45 : 1;
    for (let i = 0; i < r.length; i += 1) {
      let alpha = 0;
      const gray = (r[i]! + g[i]! + b[i]!) / 3;
      for (let c = 0; c < 3; c += 1) {
        // Det er ikke plass til mer lys enn hvitt, og ikke mer mørke enn svart.
        const wanted = base[c]! + (gray + (channels[c]![i]! - gray) * hue + shade[i]!) * strength;
        const difference = Math.min(255, Math.max(0, wanted)) - base[c]!;
        delta[c] = difference;
        alpha = Math.max(
          alpha,
          difference < 0 ? -difference / Math.max(1, base[c]!) : difference / (255 - base[c]! || 1),
        );
      }
      // Gjennomsiktigheten har bare 256 trinn. Litt tilfeldig avrunding gjør at myke overganger ikke får synlige trinn.
      const level = Math.min(255, Math.floor(alpha * 255 + random()));
      const share = level / 255;
      const at = i * 4;
      for (let c = 0; c < 3; c += 1) {
        const color = share > 0 ? base[c]! + delta[c]! / Math.max(alpha, 1e-6) : 0;
        data[at + c] = color;
        result[c] = base[c]! * (1 - share) + data[at + c]! * share;
        sum[c] = sum[c]! + result[c]!;
      }
      data[at + 3] = level;
      const seen = Math.round(0.299 * result[0]! + 0.587 * result[1]! + 0.114 * result[2]!);
      histogram[Math.min(255, seen)] = histogram[Math.min(255, seen)]! + 1;
    }
    const mean = sum.map((total) => total / r.length) as unknown as Rgb;
    const seenMean = 0.299 * mean[0] + 0.587 * mean[1] + 0.114 * mean[2];
    const shifted = (level: number) =>
      mean.map((value) => Math.min(255, Math.max(0, value + level - seenMean))) as unknown as Rgb;
    return {
      size,
      data,
      mean,
      darkest: shifted(percentile(histogram, r.length, 0.01)),
      lightest: shifted(percentile(histogram, r.length, 0.99)),
    };
  }
}

function percentile(histogram: Uint32Array, count: number, share: number): number {
  let seen = 0;
  for (let level = 0; level < histogram.length; level += 1) {
    seen += histogram[level]!;
    if (seen >= count * share) return level;
  }
  return 255;
}
