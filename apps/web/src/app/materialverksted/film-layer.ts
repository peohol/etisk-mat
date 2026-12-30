"use client";

import type { FilmOptions } from "./engine/film";
import { run } from "./engine/threads";

/* Kornet for en tegning, som et eget, gjennomsiktig bilde i størrelsen tegningen vises i. Tegningen under er fortsatt en
   skarp vektortegning. Hvert bilde regnes ut én gang. */

const layers = new Map<string, Promise<string>>();
const KEEP = 60;

interface Place {
  src: string;
  /** Størrelsen tegningen har på siden, i CSS-piksler. */
  width: number;
  height: number;
  density: number;
}

async function make({ src, width, height, density }: Place, options: FilmOptions): Promise<string> {
  // Tegningene har bare en tegneflate og ingen størrelse. Noen nettlesere kan ikke tegne dem på et lerret uten.
  const drawing = (await (await fetch(src)).text()).replace(
    /<svg(?![^>]*\swidth=)/,
    `<svg width="${width * density}" height="${height * density}"`,
  );
  const sized = URL.createObjectURL(new Blob([drawing], { type: "image/svg+xml" }));
  const image = new Image();
  image.src = sized;
  await image.decode().finally(() => URL.revokeObjectURL(sized));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * density);
  canvas.height = Math.round(height * density);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Nettleseren kan ikke tegne korn.");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const grain = await run("film", {
    pixels: data as Uint8ClampedArray<ArrayBuffer>,
    width: canvas.width,
    height: canvas.height,
    density,
    options,
  });
  context.putImageData(new ImageData(grain, canvas.width), 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
  if (!blob) throw new Error("Kornet kunne ikke lagres.");
  return URL.createObjectURL(blob);
}

export function filmLayer(place: Place, options: FilmOptions): Promise<string> {
  const key = JSON.stringify([place, options]);
  const made = layers.get(key) ?? make(place, options);
  layers.delete(key);
  layers.set(key, made);
  made.catch(() => layers.delete(key));
  for (const [oldest, old] of layers) {
    if (layers.size <= KEEP) break;
    layers.delete(oldest);
    old.then((url) => URL.revokeObjectURL(url)).catch(() => undefined);
  }
  return made;
}

/** Stil som legger kornet over alle appens illustrasjoner på en side. */
export async function filmCss(doc: Document, density: number, options: FilmOptions) {
  const places = new Map<string, Place>();
  for (const image of doc.querySelectorAll<HTMLImageElement>(
    ".em-illustration > img:first-child",
  )) {
    const { offsetWidth: width, offsetHeight: height, src } = image;
    if (width > 0 && height > 0) {
      places.set(image.getAttribute("src") ?? "", { src, width, height, density });
    }
  }
  const rules = await Promise.all(
    [...places].map(async ([src, place]) => {
      const url = await filmLayer(place, options);
      return `.em-illustration:has(>img[src="${CSS.escape(src)}"])::after{background-image:url("${url}")}`;
    }),
  );
  return `.em-illustration{position:relative}.em-illustration::after{content:"";position:absolute;inset:0;background-size:100% 100%;pointer-events:none}${rules.join("")}`;
}
