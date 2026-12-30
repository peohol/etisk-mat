import { blur, grain, layeredNoise, normalized } from "./noise";
import type { Params } from "./params";
import { scatter } from "./stone";
import type { Surface } from "./surface";

/* Keramikk. Flisen er leiren og glasuren. Lysrefleksen og kanten legges på hver knapp med CSS, så de følger formen. */

export type ClayId = "steingods" | "silkematt" | "spettet" | "dyp";
type Paint = (surface: Surface, params: Params, dark: boolean) => void;

/** Uglasert steingods: tørr og sandet, med porer og enkelte lyse korn av knust, brent leire. */
const stoneware: Paint = (surface, { scale, particles, uneven }, dark) => {
  const { size, scale: density } = surface;
  const sand = grain(size, 0.62 * density * scale, surface.layerSeed(1), 2.6);
  surface.addField(sand, 1.9);
  surface.raise(sand, 0.24);
  surface.raise(grain(size, 2.6 * density * scale, surface.layerSeed(2)), 0.35 * uneven);
  scatter(surface, 3, 58 * particles, (x, y, random) =>
    surface.stamp(
      x,
      y,
      (0.28 + random() ** 2 * 0.5) * scale,
      { value: -(9 + random() * 13), height: -0.7, rough: 0.4 },
      random,
    ),
  );
  scatter(surface, 4, 22 * particles, (x, y, random) =>
    surface.stamp(
      x,
      y,
      (0.35 + random() * 0.4) * scale,
      { value: dark ? 17 : 9, rough: 0.5 },
      random,
    ),
  );
};

/** Bølgene i en glasur som har flytt utover i ovnen. */
function flow(surface: Surface, width: number, amount: number): void {
  const { size, span } = surface;
  const count = Math.max(3, Math.round(span / width));
  const field = normalized(layeredNoise(size, count, count, 2, surface.layerSeed(1), 0.4));
  surface.addField(field, 1.5 * amount);
  surface.raise(field, width * 0.045 * amount);
}

/** Silkematt glasur: jevn og myk, som et eggeskall. Bare svake bølger og et og annet nålestikk. */
const satin: Paint = (surface, { scale, particles, uneven }) => {
  const { size, scale: density } = surface;
  flow(surface, 26 * scale, uneven);
  surface.addField(grain(size, 0.55 * density, surface.layerSeed(2)), 0.65);
  scatter(surface, 3, 3 * particles, (x, y, random) =>
    surface.stamp(x, y, (0.3 + random() * 0.3) * scale, { value: -11, height: -0.5 }, random),
  );
};

/** Spettet glasur: jern i leiren smelter gjennom og lager brune prikker, noen med en myk ring rundt. */
const speckled: Paint = (surface, { scale, particles, uneven }, dark) => {
  const { size, scale: density } = surface;
  flow(surface, 32 * scale, uneven);
  surface.addField(grain(size, 0.55 * density, surface.layerSeed(2)), 0.6);
  scatter(surface, 3, 36 * particles, (x, y, random) => {
    const radius = (0.3 + random() ** 4 * 1.25) * scale;
    const strong = random();
    if (radius > 0.72 * scale) {
      surface.stamp(
        x,
        y,
        radius * 2.1,
        { value: dark ? -6 : -9, soft: 1.5, rough: 0.3, tint: [5, 0, -7] },
        random,
      );
    }
    surface.stamp(
      x,
      y,
      radius,
      { value: -(dark ? 20 : 34) - strong * 26, rough: 0.35, soft: 0.55, tint: [9, 0, -9] },
      random,
    );
  });
  if (dark) {
    // På mørk glasur synes de lyse prikkene best.
    scatter(surface, 4, 13 * particles, (x, y, random) =>
      surface.stamp(
        x,
        y,
        (0.3 + random() ** 3 * 0.6) * scale,
        { value: 22 + random() * 18, soft: 0.6, tint: [4, 0, -6] },
        random,
      ),
    );
  }
};

/** Dyp glasur: tykk og gjennomskinnelig. Fargen samler seg i skyer nede i glasuren. */
const deep: Paint = (surface, { scale, particles, uneven }) => {
  const { size, span, scale: density } = surface;
  const count = Math.max(4, Math.round(span / (15 * scale)));
  const pools = normalized(layeredNoise(size, count, count, 4, surface.layerSeed(1), 0.6));
  const soft = blur(pools, size, 0.8 * density);
  surface.addField(soft, 2.9 * uneven, [-1, 0.4, 0.7]);
  flow(surface, 44 * scale, uneven * 0.8);
  // Ørsmå bobler fanget i glasuren.
  scatter(surface, 3, 24 * particles, (x, y, random) =>
    surface.stamp(
      x,
      y,
      (0.25 + random() * 0.4) * scale,
      { value: 9 + random() * 10, soft: 0.9 },
      random,
    ),
  );
};

export const CLAYS: Record<ClayId, Paint> = {
  steingods: stoneware,
  silkematt: satin,
  spettet: speckled,
  dyp: deep,
};
