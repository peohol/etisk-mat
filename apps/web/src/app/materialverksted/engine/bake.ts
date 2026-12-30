import { CLAYS, type ClayId } from "./clay";
import { PAPERS, type PaperId } from "./paper";
import { BASE_PARAMS, type Params } from "./params";
import { stoneClouds, STONES, type StoneId } from "./stone";
import { isDark, Surface, type Rgb, type Tile } from "./surface";

/* Fra bestilling til ferdig flis. Kjører like godt i en egen tråd i nettleseren som i Node, så de samme flisene kan lages
   på forhånd hvis materialene skal i bruk. */

export type SurfaceVariant = StoneId | PaperId | ClayId;
export interface TileOrder {
  kind: "stone" | "clouds" | "paper" | "clay";
  variant: SurfaceVariant;
  base: Rgb;
  params: Partial<Params>;
  /** Hvor mange fargenivåer lyset kan utgjøre på relieffet. */
  relief: number;
  /** Hvor lyset kommer fra, i grader. */
  angle: number;
  /** Piksler per CSS-piksel. */
  density: number;
}

/** Sidelengdene i CSS-piksler. Den grove steinflisen har en annen størrelse enn den fine, så mønstrene glir fra hverandre. */
export const TILE_SPAN: Record<TileOrder["kind"], number> = {
  stone: 512,
  clouds: 1408,
  paper: 576,
  clay: 256,
};
/** Skyene er så myke at halv oppløsning holder. */
export const CLOUD_DENSITY = 0.5;

export function bakeTile(order: TileOrder): Tile {
  const { kind, variant, base, angle, density } = order;
  const params = { ...BASE_PARAMS, ...order.params };
  const surface = new Surface(Math.round(TILE_SPAN[kind] * density), density, params.seed);
  const dark = isDark(base);
  if (kind === "clouds") stoneClouds(surface, params);
  else if (kind === "stone") STONES[variant as StoneId](surface, params, dark);
  else if (kind === "paper") PAPERS[variant as PaperId](surface, params, dark);
  else CLAYS[variant as ClayId](surface, params, dark);
  return surface.render(base, {
    strength: params.strength,
    // Relieff leses mye tydeligere på mørke flater.
    relief: order.relief * params.relief * (dark ? 0.72 : 1),
    light: { angle },
  });
}
