import { describe, expect, it } from "vitest";
import { CLAY, FILM, PAPER, STONE } from "../materials";
import type { Mode } from "../palette";
import { bakeTile, CLOUD_DENSITY, type TileOrder } from "./bake";
import { filmOverlay } from "./film";
import { BASE_PARAMS } from "./params";
import type { Tile } from "./surface";

const order = (more: Partial<TileOrder>): TileOrder => ({
  kind: "stone",
  variant: "kalkstein",
  base: STONE.kalkstein.light,
  params: {},
  relief: 6,
  angle: -45,
  density: 1,
  ...more,
});
const MODES: Mode[] = ["light", "dark"];
const ORDERS: [string, TileOrder][] = MODES.flatMap((mode) => [
  ...Object.entries(STONE).map(
    ([id, { relief, own, ...tone }]) =>
      [
        `${id} ${mode}`,
        order({ variant: id as keyof typeof STONE, base: tone[mode], relief, params: own }),
      ] as [string, TileOrder],
  ),
  ...Object.entries(PAPER).map(
    ([id, { relief, own, ...tone }]) =>
      [
        `${id} ${mode}`,
        order({
          kind: "paper",
          variant: id as keyof typeof PAPER,
          base: tone[mode],
          relief,
          params: own,
        }),
      ] as [string, TileOrder],
  ),
  ...Object.entries(CLAY).map(
    ([id, { relief, own, ...tone }]) =>
      [
        `${id} ${mode}`,
        order({
          kind: "clay",
          variant: id as keyof typeof CLAY,
          base: tone[mode].glaze,
          relief,
          params: own,
        }),
      ] as [string, TileOrder],
  ),
]);

/** Snittforskjellen mellom naboer, midt i flisen og over skjøten der den møter seg selv. */
function steps({ size, data }: Tile): { inside: number; seam: number } {
  const seen = (x: number, y: number) => data[((y % size) * size + (x % size)) * 4 + 3]!;
  const between = (at: number) => {
    let sum = 0;
    for (let i = 0; i < size; i += 1) {
      sum += Math.abs(seen(at, i) - seen(at + 1, i)) + Math.abs(seen(i, at) - seen(i, at + 1));
    }
    return sum / (size * 2);
  };
  const places = Array.from({ length: 12 }, (_, i) => Math.floor((size * (i + 0.5)) / 12));
  return {
    inside: places.reduce((sum, at) => sum + between(at), 0) / places.length,
    seam: between(size - 1),
  };
}

describe("flisene", () => {
  it.each(ORDERS)("%s er sømløs og beholder fargen", (_, wanted) => {
    const made = bakeTile(wanted);
    const { inside, seam } = steps(made);
    expect(inside).toBeGreaterThan(0);
    expect(seam).toBeLessThan(inside * 1.4 + 0.5);
    made.mean.forEach((value, i) => expect(Math.abs(value - wanted.base[i]!)).toBeLessThan(6));
  });

  it("gir samme flis hver gang, og en annen når frøet endres", () => {
    const small = order({ density: 0.5 });
    // Bytene sammenlignes direkte. `toEqual` er veldig treg på så lange lister.
    const bytes = (wanted: TileOrder) => Buffer.from(bakeTile(wanted).data.buffer);
    const first = bytes(small);
    expect(bytes(small).equals(first)).toBe(true);
    expect(bytes({ ...small, params: { seed: 8 } }).equals(first)).toBe(false);
  });

  it("er helt glatt uten styrke", () => {
    const made = bakeTile(order({ density: 0.5, params: { strength: 0 } }));
    expect(made.data.every((value) => value === 0)).toBe(true);
    expect(made.mean).toEqual(STONE.kalkstein.light);
  });

  it("har sømløse skyer", () => {
    const { inside, seam } = steps(bakeTile(order({ kind: "clouds", density: CLOUD_DENSITY })));
    expect(seam).toBeLessThan(inside * 1.4 + 0.5);
  });
});

describe("filmkornet", () => {
  const SIDE = 120;
  /** Grå flate til venstre, gjennomsiktig til høyre, og en mørk blekkstrek i det grå. */
  const drawing = () => {
    const pixels = new Uint8ClampedArray(SIDE * SIDE * 4);
    for (let y = 0; y < SIDE; y += 1) {
      for (let x = 0; x < SIDE / 2; x += 1) {
        const ink = x >= 28 && x < 34;
        pixels.set(ink ? [22, 35, 30, 255] : [150, 150, 140, 255], (y * SIDE + x) * 4);
      }
    }
    return pixels;
  };
  /** Hvor mye kornet endrer det man ser, i fargenivåer. */
  const change = (grain: Uint8ClampedArray, from: number, to: number) => {
    const source = drawing();
    let sum = 0;
    for (let y = 0; y < SIDE; y += 1) {
      for (let x = from; x < to; x += 1) {
        const at = (y * SIDE + x) * 4;
        sum += (Math.abs(grain[at + 1]! - source[at + 1]!) * grain[at + 3]!) / 255;
      }
    }
    return sum / (SIDE * (to - from));
  };

  it.each(Object.entries(FILM))("%s ligger på fargene, ikke på streker eller papir", (_, film) => {
    const grain = filmOverlay(drawing(), SIDE, SIDE, 1, {
      ...BASE_PARAMS,
      ...film.own,
      radius: film.own?.scale ?? 1,
    });
    const onColor = change(grain, 4, 20);
    expect(onColor).toBeGreaterThan(1);
    expect(change(grain, 29, 33)).toBeLessThan(onColor * 0.4);
    expect(change(grain, SIDE / 2, SIDE)).toBe(0);
  });
});
