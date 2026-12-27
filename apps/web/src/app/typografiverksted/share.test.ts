import { describe, expect, it } from "vitest";
import { contrast } from "./color";
import { PRESET_IDS, presetSetup, typeConfigSchema, withFont, type Setup } from "./config";
import { FONT_IDS, FONTS } from "./fonts";
import { decodeSetup, describeSetup, encodeSetup, shareUrl } from "./share";

const changed: Setup = (() => {
  const setup = presetSetup("b");
  const { groups } = setup.config;
  return {
    base: "b",
    name: "Søndag på hytta",
    config: {
      ...setup.config,
      cookingStep: "body",
      tech: { font: "ibm-plex-mono", size: 1.1 },
      groups: { ...groups, display: { ...groups.display, color: "#20493d", size: 1.2 } },
    },
  };
})();

describe("alternativene", () => {
  it.each(PRESET_IDS)("%s er et gyldig oppsett og beholder IBM Plex Mono til tall", (id) => {
    const { config } = presetSetup(id);
    expect(typeConfigSchema.parse(config)).toEqual(config);
    expect(config.tech.font).toBe("ibm-plex-mono");
  });

  it.each(PRESET_IDS)("%s bruker bare tykkelser skriften har", (id) => {
    for (const style of Object.values(presetSetup(id).config.groups)) {
      const [min, max] = FONTS[style.font].weights;
      for (const weight of [style.weight, style.strong]) {
        if (weight === null) continue;
        expect(weight).toBeGreaterThanOrEqual(min);
        expect(weight).toBeLessThanOrEqual(max);
      }
    }
  });

  it("holder tykkelsen innenfor det en ny skrift har", () => {
    const bold = { ...presetSetup("a").config.groups.display, weight: 900 };
    for (const font of FONT_IDS) {
      expect(withFont(bold, font).weight ?? 400).toBeLessThanOrEqual(FONTS[font].weights[1]);
    }
  });
});

describe("deling", () => {
  it.each([...PRESET_IDS.map(presetSetup), changed])("bevarer hele oppsettet", (setup) => {
    expect(decodeSetup(encodeSetup(setup))).toEqual(setup);
  });

  it("finner koden i en lenke og i teksten som kopieres", () => {
    expect(decodeSetup(shareUrl(changed, "https://eksempel.no"))).toEqual(changed);
    expect(decodeSetup(`Hei!\n${describeSetup(changed)}\nHilsen meg`)).toEqual(changed);
  });

  it("avviser ødelagte koder og verdier utenfor grensene", () => {
    const code = (value: unknown) =>
      `typo1.${Buffer.from(JSON.stringify(value)).toString("base64url")}`;
    expect(decodeSetup("noe helt annet")).toBeNull();
    expect(decodeSetup("typo1.abc")).toBeNull();
    expect(decodeSetup(code({ base: "finnes-ikke" }))).toBeNull();
    expect(decodeSetup(code({ base: "a", groups: { body: { size: 50 } } }))).toBeNull();
    expect(
      decodeSetup(code({ base: "a", groups: { body: { color: "red;}*{display:none" } } })),
    ).toBeNull();
  });
});

it("regner kontrast som WCAG", () => {
  expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
  expect(contrast("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
});
