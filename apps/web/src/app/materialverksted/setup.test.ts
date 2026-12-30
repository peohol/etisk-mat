import { describe, expect, it, vi } from "vitest";
import { bakeTile, type TileOrder } from "./engine/bake";
import { FAMILY_IDS, materialsIn } from "./materials";
import type { Mode } from "./palette";
import { changed, isChanged, isToday, PRESET_IDS, presetSetup, setupName } from "./presets";
import { configSchema, keysFor, paramsOf, rangeFor, withMaterial, withParam } from "./settings";
import { decodeSetups, describeSetup, encodeSetup, MAX_NAME, shareUrl } from "./share";
import { buildSkin } from "./skin";
import { freeName } from "./store";

// Samme fliser som i nettleseren, bare i lavere oppløsning og uten bildefil.
vi.mock("./engine/tiles", () => ({
  tile: (order: TileOrder) => {
    const density = order.density / 2;
    const { size, mean, darkest, lightest } = bakeTile({ ...order, density });
    const url = `blob:${order.kind}-${order.variant}-${order.base.join("-")}`;
    return Promise.resolve({
      url,
      size,
      mean,
      darkest,
      lightest,
      ms: 0,
      bytes: 0,
      span: size / density,
    });
  },
}));

const KOMBINASJONER = PRESET_IDS.filter((id) => id !== "today");

describe("kontrast", () => {
  const cases = KOMBINASJONER.flatMap((id) =>
    (["light", "dark"] as Mode[]).map((mode) => [id, mode] as const),
  );
  it.each(cases)("%s er lesbar i %s", async (id, mode) => {
    const skin = await buildSkin(presetSetup(id).config, { mode, textures: true, density: 1 });
    for (const { label, ratio, needs } of skin.readings) {
      expect(ratio, label).toBeGreaterThanOrEqual(needs);
    }
  });
});

describe("av og på", () => {
  const { config } = presetSetup("benk");
  it("endrer aldri mål, bare farger, bilder og skygger", async () => {
    const { css } = await buildSkin(config, { mode: "light", textures: true, density: 1 });
    expect(css).not.toMatch(
      /[{;](width|height|margin|padding|border-width|font|gap|display|line-height|inset|top|left)[a-z-]*:/,
    );
  });
  it("uten teksturer er flatene helt glatte, men har samme farger", async () => {
    const options = { mode: "light", density: 1 } as const;
    const withTexture = await buildSkin(config, { ...options, textures: true });
    const without = await buildSkin(config, { ...options, textures: false });
    expect(withTexture.css).toContain("url(");
    expect(without.css).not.toContain("url(");
    expect(without.urls).toEqual([]);
    expect(without.colors).toEqual(withTexture.colors);
  });
});

describe("oppsettet", () => {
  it("hopper over ukjente og ugyldige verdier", () => {
    const base = configSchema.parse({});
    expect(
      configSchema.parse({ stone: { material: "marmor", tone: "mye" }, tuning: { marmor: {} } }),
    ).toEqual(base);
  });

  it("husker bare det som er endret", () => {
    const { config } = presetSetup("benk");
    const more = withParam(config, "bomull", "strength", 0.3);
    expect(paramsOf(more, "bomull").strength).toBe(0.3);
    expect(withParam(more, "bomull", "strength", paramsOf(config, "bomull").strength)).toEqual(
      config,
    );
  });

  it("bytter steinen i mørk modus uten å røre den lyse", () => {
    const { config } = presetSetup("benk");
    const next = withMaterial(config, "stone", "granitt", true);
    expect(next.stone).toEqual({ ...config.stone, night: "granitt" });
  });

  it("har verdiene innenfor bryterne", () => {
    for (const preset of PRESET_IDS) {
      const { config } = presetSetup(preset);
      for (const family of FAMILY_IDS) {
        for (const [id] of materialsIn(family)) {
          for (const key of keysFor(id)) {
            const { min, max } = rangeFor(id, key);
            const value = paramsOf(config, id)[key];
            expect(value, `${preset} ${id} ${key}`).toBeGreaterThanOrEqual(min);
            expect(value, `${preset} ${id} ${key}`).toBeLessThanOrEqual(max);
          }
        }
      }
    }
  });

  it("går over til den anbefalte når man endrer appen i dag", () => {
    const next = changed(presetSetup("today"), (config) =>
      withMaterial(config, "paper", "washi", false),
    );
    expect(isToday(next)).toBe(false);
    expect(isChanged(next)).toBe(true);
    expect(setupName(next)).toBe("Kjøkkenbenk (endret)");
  });
});

describe("deling", () => {
  const setup = {
    ...changed(presetSetup("svaberg"), (config) => withParam(config, "bomull", "strength", 0.3)),
    name: "Søndag på Øya",
  };
  it("tåler en tur gjennom kode, lenke og tekst", () => {
    for (const text of [
      encodeSetup(setup),
      shareUrl(setup, "https://eksempel.no"),
      `Hei!\n${describeSetup(setup)}\nTakk.`,
    ]) {
      expect(decodeSetups(text)).toEqual([setup]);
    }
  });
  it("beskriver alle verdiene i klartekst", () => {
    const text = describeSetup(setup);
    for (const family of FAMILY_IDS) {
      for (const key of keysFor(setup.config[family].material)) {
        expect(text).toContain(rangeFor(setup.config[family].material, key).label.toLowerCase());
      }
    }
    expect(text).toContain("Bygger på Svaberg, med endringer.");
  });
  it("godtar ikke koder som er ødelagt", () => {
    expect(decodeSetups("mat1.tull og mat1.e30")).toEqual([]);
  });
});

it("finner et ledig navn som ikke blir for langt", () => {
  expect(freeName("Søndag", [])).toBe("Søndag");
  expect(freeName("Søndag", ["Søndag", "Søndag 2"])).toBe("Søndag 3");
  const long = "a".repeat(MAX_NAME);
  expect(freeName(long, [long])).toHaveLength(MAX_NAME);
});
