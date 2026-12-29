import { describe, expect, it } from "vitest";
import { presetSetup, PRESET_IDS, PRESETS, type Setup } from "./presets";
import { withGroupFrom, withSetting } from "./settings";
import { decodeSetups, describeSetup, encodeSetup, shareUrl } from "./share";
import { freeName } from "./store";

const changed: Setup = {
  base: "best",
  name: "Søndag på hytta",
  config: withSetting(
    withSetting(
      withGroupFrom(PRESETS.best.config, "page", PRESETS.b.config),
      "card_numberFont",
      "sans",
    ),
    "color_saturation",
    80,
  ),
};
const code = (value: unknown) =>
  `skar1.${Buffer.from(JSON.stringify(value)).toString("base64url")}`;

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
    expect(decodeSetups("noe helt annet skar1.abc")).toEqual([]);
    expect(decodeSetups(code({ base: "finnes-ikke" }))).toEqual([]);
    const [setup] = decodeSetups(
      code({
        base: "today",
        set: { card_form: "red;}*{display:none", card_thickness: 9999, ukjent: 1 },
      }),
    );
    expect(setup?.config).toEqual({});
  });
});

it("gir ledige navn", () => {
  expect(freeName("Søndag", [])).toBe("Søndag");
  expect(freeName("Søndag", ["Søndag", "Søndag 2"])).toBe("Søndag 3");
  expect(freeName("x".repeat(60), ["x".repeat(60)])).toHaveLength(60);
});
