import { blur, cells, grain, layeredNoise, normalized, smoothNoise } from "./noise";
import type { Params } from "./params";
import type { Surface } from "./surface";
import { type Tint } from "./surface";

/* Naturstein. Den fine flisen har korn, krystaller, porer og relieff. Den grove har bare langsomme variasjoner i lyshet og
   farge. De to har ulik størrelse, så mønsteret først gjentar seg etter mange skjermer. */

export type StoneId = "kalkstein" | "sandstein" | "granitt" | "kleberstein";
type Paint = (surface: Surface, params: Params, dark: boolean) => void;

const scatter = (
  surface: Surface,
  layer: number,
  per: number,
  draw: (x: number, y: number, random: () => number) => void,
) => {
  const random = surface.random(layer);
  const { span } = surface;
  // `per` er antall per 100 × 100 CSS-piksler.
  const count = Math.round((per * span * span) / 10000);
  for (let i = 0; i < count; i += 1) draw(random() * span, random() * span, random);
};
export { scatter };

/** Kalkstein: tett og matt, med ørsmå groper og bleke skjellrester. */
const limestone: Paint = (surface, { scale, particles }, dark) => {
  const { size, scale: density } = surface;
  surface.addField(grain(size, 0.42 * scale * density, surface.layerSeed(1)), 1.25);
  const powder = grain(size, 1.5 * scale * density, surface.layerSeed(2), 4);
  surface.addField(powder, 0.75, [0.25, 0, -0.35]);
  surface.raise(powder, 0.16);
  // Porer: små groper med mørk bunn.
  scatter(surface, 3, 26 * particles, (x, y, random) => {
    const radius = (0.35 + random() ** 3 * 1.15) * scale;
    surface.stamp(
      x,
      y,
      radius,
      {
        value: -5 - random() * 6,
        height: -1.1 * radius,
        rough: 0.5,
        stretch: 1 + random() * 0.8,
        angle: random() * 3.14,
        tint: [1, 0, -1.5],
      },
      random,
    );
  });
  // Skjellrester: korte buer og flak, litt blekere enn steinen.
  scatter(surface, 4, 2.6 * particles, (x, y, random) => {
    const radius = (2 + random() * 5) * scale;
    const start = random() * 6.28;
    const sweep = 0.7 + random() * 1.7;
    const oval = 0.55 + random() * 0.45;
    const turn = random() * 3.14;
    const points = Array.from({ length: Math.max(6, Math.ceil(radius * 5)) }, (_, i) => {
      const at = start + (sweep * i) / Math.max(5, Math.ceil(radius * 5) - 1);
      const px = Math.cos(at) * radius;
      const py = Math.sin(at) * radius * oval;
      return [
        x + px * Math.cos(turn) - py * Math.sin(turn),
        y + px * Math.sin(turn) + py * Math.cos(turn),
      ] as const;
    });
    surface.fibre(points, (0.5 + random() * 0.7) * scale, dark ? 9 : random() < 0.6 ? 5 : -6, {
      height: 0.35,
      tint: [0.5, 0, -1],
    });
  });
};

const SAND: readonly Tint[] = [
  [3, 0, -5],
  [5, -1, -4],
  [0, 0, 0],
  [-1, 0, 2],
  [4, 2, -3],
];
/** Sandstein: avrundede korn i ulike varme toner, tett i tett, med svake lag fra avsetningen. */
const sandstone: Paint = (surface, { scale, particles }) => {
  const { size, span } = surface;
  for (const [layer, width, share] of [
    [1, 2.1, 1],
    [2, 3.4, 0.55],
  ] as const) {
    const count = Math.round(span / (width * scale));
    const { near, id } = cells(size, count, surface.layerSeed(layer));
    for (let i = 0; i < near.length; i += 1) {
      const own = id[i]!;
      const dome = Math.max(0, 1 - near[i]! * near[i]! * 1.9);
      surface.height[i] = surface.height[i]! + dome * 0.42 * scale * share;
      const tint = SAND[Math.floor(own * 977) % SAND.length]!;
      surface.add(
        i,
        ((own * 31.7) % 1) * 7 * share - 3.5 * share - (1 - dome) * 1.6,
        tint,
        0.55 * share,
      );
    }
  }
  // Enkelte mørkere korn av jern og glimmer.
  scatter(surface, 5, 7 * particles, (x, y, random) =>
    surface.stamp(
      x,
      y,
      (0.5 + random() * 0.6) * scale,
      { value: -13 - random() * 9, rough: 0.3, tint: [4, -1, -4] },
      random,
    ),
  );
  // Lagdeling: bred og vannrett, og så svak at den bare anes.
  const bend = smoothNoise(size, 2, 2, surface.layerSeed(6));
  const layers = smoothNoise(size, 2, Math.max(4, Math.round(span / 34)), surface.layerSeed(7));
  for (let i = 0; i < layers.length; i += 1) {
    const from = (i + Math.round(bend[i]! * 5) * size + layers.length) % layers.length;
    surface.add(i, layers[from]! * 1.5, [0.5, 0, -0.8], layers[from]!);
  }
};

/** Granitt: krystaller av lys feltspat og gjennomskinnelig kvarts, med spredt, mørk glimmer. */
const granite: Paint = (surface, { scale, particles }, dark) => {
  const { size, span, scale: density } = surface;
  const warp = smoothNoise(size, Math.round(span / 9), Math.round(span / 9), surface.layerSeed(1));
  const field = new Float32Array(size * size);
  const warm = new Float32Array(size * size);
  for (const [layer, width, share] of [
    [2, 4.4, 0.8],
    [3, 2.3, 0.75],
    [7, 1.3, 0.45],
  ] as const) {
    const count = Math.round(span / (width * scale));
    const crystals = cells(size, count, surface.layerSeed(layer));
    for (let i = 0; i < field.length; i += 1) {
      const kind = crystals.id[i]!;
      // Feltspat er lys og varm, kvarts er grå og litt mørkere.
      const tone = kind < 0.52 ? 2.5 : kind < 0.86 ? -2.8 : -0.4;
      field[i] = field[i]! + (tone + ((kind * 53) % 1) * 3.4 - 1.7) * share;
      warm[i] = warm[i]! + (kind < 0.52 ? ((kind * 17) % 1) * 2.4 : -1) * share;
      if (crystals.border[i]! < 0.07) field[i] = field[i]! - 1.4 * share;
    }
  }
  const soft = blur(field, size, 0.34 * density);
  for (let i = 0; i < soft.length; i += 1) {
    surface.add(i, soft[i]! + warp[i]! * 1.1, [1, 0.1, -0.8], warm[i]!);
  }
  surface.raise(soft, 0.035);
  // Glimmer: små, kantete flak som samler seg litt.
  const clusters = smoothNoise(
    size,
    Math.round(span / 46),
    Math.round(span / 46),
    surface.layerSeed(4),
  );
  scatter(surface, 5, 62 * particles, (x, y, random) => {
    const at = Math.floor(y * density) * size + Math.floor(x * density);
    if (random() > 0.35 + clusters[at]! * 0.9) return;
    surface.stamp(
      x,
      y,
      (0.4 + random() ** 2 * 1.15) * scale,
      {
        value: dark ? -16 : -26 - random() * 16,
        rough: 0.55,
        stretch: 1 + random() * 1.3,
        angle: random() * 3.14,
        soft: 0.5,
        tint: [-1, 0, 2],
      },
      random,
    );
  });
  // Noen få blanke krystallflater.
  scatter(surface, 6, 5 * particles, (x, y, random) =>
    surface.stamp(
      x,
      y,
      (0.35 + random() * 0.45) * scale,
      { value: dark ? 24 : 10, rough: 0.4, stretch: 1.4, angle: random() * 3.14 },
      random,
    ),
  );
};

/** Kleberstein: myk og talkholdig, med rolige skyer og tynne flak av talk. */
const soapstone: Paint = (surface, { scale, particles }, dark) => {
  const { size, span, scale: density } = surface;
  const wide = Math.max(3, Math.round(span / (58 * scale)));
  const drift = layeredNoise(size, wide, wide, 3, surface.layerSeed(1));
  const cloud = layeredNoise(size, wide * 2, wide * 2, 5, surface.layerSeed(2), 0.62);
  // Skyene skyves av hverandre, så de flyter i stedet for å ligge i rutenett.
  const flow = new Float32Array(cloud.length);
  const reach = 9 * density * scale;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = y * size + x;
      const push = Math.round(drift[i]! * reach);
      const from = ((y + push + size * 4) % size) * size + ((x + push * 2 + size * 8) % size);
      flow[i] = cloud[from]!;
    }
  }
  const soft = normalized(blur(flow, size, 0.6 * density));
  surface.addField(soft, 1.25, [-0.4, 0.2, 0]);
  surface.raise(soft, 0.12);
  surface.addField(grain(size, 0.4 * density * scale, surface.layerSeed(3)), dark ? 1 : 0.8);
  // Talk: tynne, bleke flak i alle retninger.
  scatter(surface, 4, 30 * particles, (x, y, random) =>
    surface.stamp(
      x,
      y,
      (0.28 + random() * 0.34) * scale,
      {
        value: (dark ? 9 : 5) + random() * 9,
        stretch: 2 + random() * 4.5,
        angle: random() * 3.14,
        soft: 0.9,
        tint: [-1, 1, 0],
      },
      random,
    ),
  );
  scatter(surface, 5, 7 * particles, (x, y, random) =>
    surface.stamp(
      x,
      y,
      (0.5 + random() * 1.1) * scale,
      {
        value: -5 - random() * 6,
        rough: 0.6,
        stretch: 1 + random(),
        angle: random() * 3.14,
        soft: 0.8,
        tint: [-1, 1, 0],
      },
      random,
    ),
  );
};

export const STONES: Record<StoneId, Paint> = {
  kalkstein: limestone,
  sandstein: sandstone,
  granitt: granite,
  kleberstein: soapstone,
};

/** Langsomme skyer av lyshet og farge, i en stor og grov flis. */
export function stoneClouds(surface: Surface, { clouds, cloudSize }: Params): void {
  const { size, span } = surface;
  const count = Math.max(2, Math.round(span / cloudSize));
  const shade = normalized(layeredNoise(size, count, count, 4, surface.layerSeed(1), 0.55));
  const hue = normalized(layeredNoise(size, count, count + 1, 2, surface.layerSeed(2)));
  for (let i = 0; i < shade.length; i += 1) {
    surface.add(i, shade[i]! * 1.5 * clouds, [0.4, 0.05, -0.55], hue[i]! * clouds);
  }
}
