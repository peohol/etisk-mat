import { afterEach, expect, it, vi } from "vitest";
import type { TileOrder } from "./bake";
import { hold, tile } from "./tiles";

vi.mock("./threads", () => ({
  run: () => Promise.resolve({ blob: new Blob(["flis"]), size: 1, ms: 0 }),
}));
afterEach(() => vi.restoreAllMocks());

const order = (angle: number): TileOrder => ({
  kind: "clay",
  variant: "silkematt",
  base: [0, 0, 0],
  params: {},
  relief: 0,
  angle,
  density: 1,
});

it("slipper de eldste flisene, men aldri en som vises", async () => {
  const revoke = vi.spyOn(URL, "revokeObjectURL");
  const [held, old] = await Promise.all([tile(order(0)), tile(order(1))]);
  const release = hold([held.url]);
  for (let angle = 2; angle < 200; angle += 1) await tile(order(angle));
  const gone = () => revoke.mock.calls.map(([url]) => url);
  expect(gone()).toContain(old.url);
  expect(gone()).not.toContain(held.url);
  expect((await tile(order(0))).url).toBe(held.url);

  release();
  for (let angle = 200; angle < 400; angle += 1) await tile(order(angle));
  expect(gone()).toContain(held.url);
});
