"use client";

import type { TileOrder } from "./bake";
import { run } from "./threads";
import type { DrawnTile } from "./worker";

/* Flisene verkstedet har laget. Hver flis lages én gang og gjenbrukes av alle flater som trenger den. */

export interface ReadyTile extends Omit<DrawnTile, "blob"> {
  url: string;
  /** Sidelengden i CSS-piksler, regnet ut så hver piksel i flisen treffer én piksel på skjermen. */
  span: number;
  bytes: number;
}

/** Så mange fliser holdes klare. De eldste slippes først. */
const KEEP = 120;
const tiles = new Map<string, Promise<ReadyTile>>();

async function make(order: TileOrder): Promise<ReadyTile> {
  const { blob, ...drawn } = await run("tile", order);
  return {
    ...drawn,
    url: URL.createObjectURL(blob),
    span: drawn.size / order.density,
    bytes: blob.size,
  };
}

export function tile(order: TileOrder): Promise<ReadyTile> {
  const key = JSON.stringify(order);
  const made = tiles.get(key) ?? make(order);
  // Legges bakerst igjen, så det som er i bruk, er det siste som slippes.
  tiles.delete(key);
  tiles.set(key, made);
  made.catch(() => tiles.delete(key));
  for (const [oldest, old] of tiles) {
    if (tiles.size <= KEEP) break;
    tiles.delete(oldest);
    old.then(({ url }) => URL.revokeObjectURL(url)).catch(() => undefined);
  }
  return made;
}
