import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  matchingPreset,
  presetSetup,
  PRESET_IDS,
  PRESETS,
  SHOWN_PRESETS,
  type Setup,
} from "./presets";
import {
  GROUP_IDS,
  isSameConfig,
  parseConfig,
  setting,
  SETTING_IDS,
  settingsIn,
  toDocument,
  withGroupFrom,
  withSetting,
} from "./settings";
import { decodeSetups, describeSetup, encodeSetup, shareUrl } from "./share";
import { freeName } from "./store";

const changed: Setup = {
  base: "b",
  name: "Søndag på hytta",
  config: withSetting(
    withSetting(
      withGroupFrom(PRESETS.b.config, "catalog", PRESETS.d.config),
      "imageRadius",
      undefined,
    ),
    "gap",
    8,
  ),
};
const code = (value: unknown) =>
  `layout1.${Buffer.from(JSON.stringify(value)).toString("base64url")}`;

describe("retningene", () => {
  it.each(PRESET_IDS)("%s har bare gyldige verdier", (id) => {
    expect(parseConfig(PRESETS[id].config)).toEqual(PRESETS[id].config);
  });

  it("«I dag» endrer ingenting på siden", () => {
    expect(toDocument(PRESETS.today.config)).toEqual({ attributes: {}, variables: {} });
  });

  it("er forskjellige i alle deler av appen", () => {
    for (const group of GROUP_IDS) {
      const kinds = SHOWN_PRESETS.filter((id) => id !== "own").filter(
        (id, index, all) =>
          all.findIndex((other) =>
            isSameConfig(PRESETS[id].config, PRESETS[other].config, [group]),
          ) === index,
      );
      expect(kinds.length, group).toBeGreaterThanOrEqual(4);
    }
  });

  it("alle valg har en stilregel", () => {
    const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
    const css = read("./variants.css");
    // Noen få valg endrer hva som vises, og leses av komponenten.
    const component = read("../../components/IngredientCategoryBrowser.tsx");
    for (const id of SETTING_IDS) {
      const definition = setting(id);
      if (definition.kind !== "choice") continue;
      for (const option of Object.keys(definition.options)) {
        const { attributes, variables } = toDocument({ [id]: option });
        const names = [
          ...Object.entries(attributes).map(([name, value]) =>
            name === "data-lx" ? value : `${name}="${value}"`,
          ),
          ...Object.keys(variables),
        ];
        const known = names.some(
          (name) =>
            css.includes(name) ||
            css.includes(name.replace(/=.*/, "]")) ||
            component.includes(`useLayoutChoice("${name.replace(/^data-lx-|=.*$/g, "")}")`),
        );
        expect(known, `${id}: ${option}`).toBe(true);
      }
    }
  });
});

describe("kombinasjoner", () => {
  it("henter bare den ene gruppa", () => {
    const mixed = withGroupFrom(PRESETS.b.config, "card", PRESETS.c.config);
    for (const group of GROUP_IDS) {
      expect(matchingPreset(mixed, group, "b"), group).toBe(group === "card" ? "c" : "b");
    }
    for (const id of settingsIn("card")) expect(mixed[id]).toEqual(PRESETS.c.config[id]);
  });
});

describe("deling", () => {
  it.each([...PRESET_IDS.map(presetSetup), changed])("bevarer hele oppsettet", (setup) => {
    expect(decodeSetups(encodeSetup(setup))).toEqual([setup]);
  });

  it("finner koden i en lenke og i teksten som kopieres", () => {
    expect(decodeSetups(shareUrl(changed, "https://eksempel.no"))).toEqual([changed]);
    const both = `${describeSetup(changed)}\n\n${describeSetup(presetSetup("d"))}`;
    expect(decodeSetups(both)).toEqual([changed, presetSetup("d")]);
  });

  it("hopper over ødelagte koder og ugyldige verdier", () => {
    expect(decodeSetups("noe helt annet layout1.abc")).toEqual([]);
    expect(decodeSetups(code({ base: "finnes-ikke" }))).toEqual([]);
    const [setup] = decodeSetups(
      code({ base: "today", set: { page: "red;}*{display:none", imageRadius: 9999, ukjent: 1 } }),
    );
    expect(setup?.config.page).toBeUndefined();
    expect(setup?.config.imageRadius ?? 0).toBeLessThan(100);
    expect(setup?.config).not.toHaveProperty("ukjent");
  });
});

it("gir ledige navn", () => {
  expect(freeName("Søndag", [])).toBe("Søndag");
  expect(freeName("Søndag", ["Søndag", "Søndag 2"])).toBe("Søndag 3");
  expect(freeName("x".repeat(60), ["x".repeat(60)])).toHaveLength(60);
});
