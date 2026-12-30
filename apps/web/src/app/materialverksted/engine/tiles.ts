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

/** Så mange fliser holdes klare. De eldste slippes først, men aldri en flis som vises. */
const KEEP = 120;
interface Kept {
  made: Promise<ReadyTile>;
  /** Adressen når flisen er ferdig. */
  url: string | null;
}
const tiles = new Map<string, Kept>();
/** Hvor mange steder hver adresse er i bruk. */
const shown = new Map<string, number>();

/** Holder på flisene så lenge de vises. Svaret slipper dem igjen. */
export function hold(urls: readonly string[]): () => void {
  for (const url of urls) shown.set(url, (shown.get(url) ?? 0) + 1);
  return () => {
    for (const url of urls) {
      const left = (shown.get(url) ?? 1) - 1;
      if (left > 0) shown.set(url, left);
      else shown.delete(url);
    }
  };
}

function trim(): void {
  for (const [key, { url }] of tiles) {
    if (tiles.size <= KEEP) return;
    if (url === null || shown.has(url)) continue;
    tiles.delete(key);
    URL.revokeObjectURL(url);
  }
}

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
  const known = tiles.get(key);
  if (known) {
    // Legges bakerst igjen, så det som nettopp er brukt, er det siste som slippes.
    tiles.delete(key);
    tiles.set(key, known);
    return known.made;
  }
  const kept: Kept = { made: make(order), url: null };
  tiles.set(key, kept);
  kept.made.then(
    ({ url }) => {
      kept.url = url;
      trim();
    },
    () => tiles.delete(key),
  );
  return kept.made;
}
