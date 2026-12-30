import { bakeTile, type TileOrder } from "./bake";
import { filmOverlay, type FilmOptions } from "./film";
import type { Rgb } from "./surface";

/* Regner ut fliser og filmkorn i en egen tråd, så siden aldri hakker mens det pågår. */

export interface FilmOrder {
  pixels: Uint8ClampedArray<ArrayBuffer>;
  width: number;
  height: number;
  density: number;
  options: FilmOptions;
}
export interface DrawnTile {
  blob: Blob;
  size: number;
  mean: Rgb;
  darkest: Rgb;
  lightest: Rgb;
  ms: number;
}

async function drawTile(order: TileOrder): Promise<DrawnTile> {
  const started = performance.now();
  const { size, data, mean, darkest, lightest } = bakeTile(order);
  const ms = performance.now() - started;
  const image = new ImageData(data, size, size);
  const drawOn = (context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null) => {
    if (!context) throw new Error("Nettleseren kan ikke tegne teksturer.");
    context.putImageData(image, 0, 0);
  };
  let blob: Blob;
  if (typeof OffscreenCanvas === "undefined") {
    const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
    drawOn(canvas.getContext("2d"));
    blob = await new Promise((resolve, reject) =>
      canvas.toBlob((made) => (made ? resolve(made) : reject(new Error("Ingen flis")))),
    );
  } else {
    const canvas = new OffscreenCanvas(size, size);
    drawOn(canvas.getContext("2d"));
    blob = await canvas.convertToBlob({ type: "image/png" });
  }
  return { blob, size, mean, darkest, lightest, ms };
}

export const JOBS = {
  tile: drawTile,
  film: ({ pixels, width, height, density, options }: FilmOrder) =>
    Promise.resolve(filmOverlay(pixels, width, height, density, options)),
};
export type JobName = keyof typeof JOBS;
export type JobInput<Name extends JobName> = Parameters<(typeof JOBS)[Name]>[0];
export type JobOutput<Name extends JobName> = Awaited<ReturnType<(typeof JOBS)[Name]>>;
export interface JobRequest {
  id: number;
  name: JobName;
  input: unknown;
}
export type JobReply = { id: number; output: unknown } | { id: number; failed: true };

const scope = globalThis as unknown as {
  WorkerGlobalScope?: unknown;
  onmessage: ((event: MessageEvent<JobRequest>) => void) | null;
  postMessage: (reply: JobReply) => void;
};
if (scope.WorkerGlobalScope) {
  scope.onmessage = ({ data: { id, name, input } }) => {
    (JOBS[name] as (input: unknown) => Promise<unknown>)(input).then(
      (output) => scope.postMessage({ id, output }),
      () => scope.postMessage({ id, failed: true }),
    );
  };
}
