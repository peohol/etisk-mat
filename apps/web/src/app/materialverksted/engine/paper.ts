import { blur, cells, grain, layeredNoise, normalized } from "./noise";
import type { Params } from "./params";
import { scatter } from "./stone";
import type { Surface } from "./surface";
import { type Tint } from "./surface";

/* Naturpapir. Fibrene tegnes én og én, med egen lengde, tykkelse, retning og bøy. */

export type PaperId = "naturpapir" | "bomull" | "washi" | "kunstnerpapir";
type Paint = (surface: Surface, params: Params, dark: boolean) => void;

/** En fiber som bøyer seg jevnt, med litt tilfeldig sving. */
function curve(
  x: number,
  y: number,
  length: number,
  bend: number,
  angle: number,
  random: () => number,
): [number, number][] {
  const step = 0.45;
  const count = Math.max(4, Math.ceil(length / step));
  const points: [number, number][] = [];
  let heading = angle;
  let turning = (random() - 0.5) * bend;
  let px = x;
  let py = y;
  for (let i = 0; i <= count; i += 1) {
    points.push([px, py]);
    turning += (random() - 0.5) * bend * 0.09;
    turning *= 0.985;
    heading += turning * step * 0.06;
    px += Math.cos(heading) * step;
    py += Math.sin(heading) * step;
  }
  return points;
}

/** Papirmassen legger seg litt ujevnt. Det ses som svake skyer når papiret holdes opp mot lyset. */
function pulp(surface: Surface, width: number, amount: number, tint: Tint): Float32Array {
  const { size, span } = surface;
  const count = Math.max(3, Math.round(span / width));
  const field = normalized(layeredNoise(size, count, count, 3, surface.layerSeed(1), 0.6));
  surface.addField(field, amount, tint);
  return field;
}

/** Ubleket naturpapir: korte, varme trefibre på kryss og tvers, og enkelte barkfliser. */
const natural: Paint = (surface, { scale, fibres, fibreLength, flecks, clouds }, dark) => {
  const { size, scale: density } = surface;
  pulp(surface, 15 * scale, 0.75 * clouds, [0.3, 0, -0.5]);
  surface.addField(grain(size, 0.45 * density * scale, surface.layerSeed(2)), 0.8);
  scatter(surface, 3, 88 * fibres, (x, y, random) => {
    const length = (5 + random() ** 2 * 20) * fibreLength;
    const bright = random() < (dark ? 0.62 : 0.42);
    surface.fibre(
      curve(x, y, length, 1.5, random() * 6.28, random),
      (0.3 + random() * 0.45) * scale,
      bright ? 3 + random() * 3 : -(2.2 + random() * 4.2),
      { tint: bright ? [0, 0, 0] : [1.4, 0, -2.4], height: 0.14 },
    );
  });
  scatter(surface, 4, 1.5 * flecks, (x, y, random) =>
    surface.stamp(
      x,
      y,
      (0.3 + random() * 0.42) * scale,
      {
        value: dark ? 14 : -(20 + random() * 26),
        stretch: 1.6 + random() * 3.2,
        angle: random() * 3.14,
        rough: 0.3,
        soft: 0.6,
        tint: [7, 0, -9],
      },
      random,
    ),
  );
};

/** Bomullspapir: tett filt uten synlige fibre. Overflaten er bare en myk tann i lyset. */
const cotton: Paint = (surface, { scale, clouds }) => {
  const { size, scale: density } = surface;
  pulp(surface, 34 * scale, 0.55 * clouds, [0.2, 0, -0.25]);
  surface.raise(grain(size, 1.05 * density * scale, surface.layerSeed(2), 3.2), 0.42);
  surface.raise(grain(size, 2.5 * density * scale, surface.layerSeed(3), 3), 0.5);
  surface.addField(grain(size, 0.4 * density, surface.layerSeed(4)), 0.35);
};

/** Washi: lange, silkeaktige barkfibre som ligger over hverandre i et nesten gjennomskinnelig ark. */
const washi: Paint = (surface, { scale, fibres, fibreLength, flecks, clouds }, dark) => {
  const { size, scale: density } = surface;
  pulp(surface, 26 * scale, 1.05 * clouds, [0.2, 0, -0.4]);
  surface.addField(grain(size, 0.5 * density * scale, surface.layerSeed(2)), 0.45);
  const direction = -0.45;
  scatter(surface, 3, 7.2 * fibres, (x, y, random) => {
    const length = (45 + random() * 125) * fibreLength;
    // De fleste følger retningen papiret ble dyppet i.
    const angle = direction + (random() + random() + random() - 1.5) * 2.1;
    const light = random() < (dark ? 0.85 : 0.6);
    const path = curve(x, y, length, 1.15, angle, random);
    const width = (0.35 + random() ** 2 * 0.95) * scale;
    // Skyggesiden av fiberen, og så selve fiberen.
    surface.fibre(path, width, light ? 4 + random() * 4 : -(2.6 + random() * 3.2), {
      tint: light ? [0, 0, 0] : [0.8, 0, -1.4],
      height: 0.3 * scale,
    });
  });
  // Kortere fibre mellom de lange.
  scatter(surface, 4, 17 * fibres, (x, y, random) =>
    surface.fibre(
      curve(x, y, (9 + random() * 22) * fibreLength, 2.2, random() * 6.28, random),
      (0.28 + random() * 0.3) * scale,
      random() < 0.5 ? 3 : -2.6,
      { height: 0.12 },
    ),
  );
  scatter(surface, 5, 0.4 * flecks, (x, y, random) =>
    surface.fibre(
      curve(x, y, 2.5 + random() * 6, 3, random() * 6.28, random),
      (0.45 + random() * 0.45) * scale,
      dark ? 13 : -(16 + random() * 16),
      { tint: [5, 0, -7] },
    ),
  );
};

/** Kunstnerpapir: kaldpresset, med groper etter filten. Lyset fra siden gjør mesteparten av jobben. */
const artist: Paint = (surface, { scale, clouds }) => {
  const { size, span, scale: density } = surface;
  pulp(surface, 40 * scale, 0.5 * clouds, [0.2, 0, -0.25]);
  const count = Math.round(span / (5.2 * scale));
  const { near } = cells(size, count, surface.layerSeed(2), 1);
  const dents = normalized(blur(near, size, 0.95 * density * scale));
  const uneven = normalized(
    layeredNoise(
      size,
      Math.round(count * 0.55),
      Math.round(count * 0.55),
      3,
      surface.layerSeed(3),
      0.7,
    ),
  );
  surface.raise(dents, 0.62 * scale);
  surface.raise(uneven, 0.55 * scale);
  surface.addField(dents, -0.55);
  surface.raise(grain(size, 0.55 * density * scale, surface.layerSeed(4)), 0.1);
};

export const PAPERS: Record<PaperId, Paint> = {
  naturpapir: natural,
  bomull: cotton,
  washi,
  kunstnerpapir: artist,
};
