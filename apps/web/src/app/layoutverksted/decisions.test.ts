import { describe, expect, it } from "vitest";
import { DECISIONS } from "./decisions";
import { PRESETS } from "./presets";
import { SCREENS } from "./screens";

const all = DECISIONS.flatMap(({ items }) => items);

describe("gjennomgangen av blandingen", () => {
  it("viser til sider som finnes, og har unike titler", () => {
    const screens = SCREENS.map(({ id }) => id);
    expect(all.filter(({ screen }) => !screens.includes(screen))).toEqual([]);
    expect(new Set(all.map(({ title }) => title)).size).toBe(all.length);
  });

  it("lar deg bare prøve noe annet enn det som er foreslått", () => {
    for (const { toggle } of all) {
      if (toggle) expect(PRESETS.own.config[toggle.id]).not.toEqual(toggle.other);
    }
  });
});
