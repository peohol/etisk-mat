import { describe, expect, it } from "vitest";
import { scoreState } from "@etisk-mat/ui";
import type { Score } from "@etisk-mat/domain";
import { demoScores, ethicsOf, partsOf, SCENARIOS } from "./demo";
import { isChanged, matchingPreset, presetSetup, PRESET_IDS, PRESETS } from "./presets";
import {
  colorDesign,
  formOf,
  GROUP_IDS,
  parseConfig,
  relevantSettings,
  SETTING_IDS,
  setting,
  surfaceDesign,
  valueOf,
  withGroupFrom,
  withSetting,
} from "./settings";
import { colorsAt, contrast, PALETTES, type Palette } from "./viz/colors";
import { rankFactors, shareOf } from "./viz/explanation";
import { lanes } from "./viz/graphics";
import { BAND_STARTS, BANDS, readScore } from "./viz/reading";

const PAPER = "#fffdf7";
const PAGE = "#f4f1e8";
const design = {
  surface: "page" as const,
  look: surfaceDesign({}, "page"),
  color: colorDesign({}),
  quality: {
    style: "signal",
    overview: "prelim",
    page: "low",
    sign: "circa",
    words: "basis",
  } as const,
};
const score = (value: number, confidence: number) => ({ value, confidence }) as Score;

describe("retningene", () => {
  it.each(PRESET_IDS)("%s har bare gyldige verdier som skiller seg fra formen", (id) => {
    const { config } = PRESETS[id];
    expect(parseConfig(config)).toEqual(config);
    expect(isChanged(presetSetup(id))).toBe(false);
  });

  it("«Din blanding» er ringen med «~» og dagens filter", () => {
    const { config } = PRESETS.mine;
    expect(surfaceDesign(config, "card").form).toBe("ring");
    expect(surfaceDesign(config, "page").form).toBe("ring");
    expect(valueOf(config, "quality_sign")).toBe("tilde");
    expect(formOf(config, "filter")).toBe("today");
  });
  it("blander én gruppe om gangen", () => {
    const mixed = withGroupFrom(PRESETS.a.config, "page", PRESETS.b.config);
    for (const group of GROUP_IDS) {
      expect(matchingPreset(mixed, group, "a"), group).toBe(group === "page" ? "b" : "a");
    }
  });

  it("standardverdiene ligger innenfor glidebryterne", () => {
    for (const preset of PRESET_IDS) {
      for (const id of SETTING_IDS) {
        const definition = setting(id);
        const value = valueOf(PRESETS[preset].config, id);
        if (definition.kind === "range") {
          expect(value, `${preset} ${id}`).toBeGreaterThanOrEqual(definition.min);
          expect(value, `${preset} ${id}`).toBeLessThanOrEqual(definition.max);
        } else expect(Object.keys(definition.options), `${preset} ${id}`).toContain(value);
      }
    }
  });

  it("en ny form starter med sine egne mål", () => {
    const thick = withSetting(PRESETS.a.config, "card_thickness", 20);
    const changed = withSetting(thick, "card_form", "thermo");
    expect(formOf(changed, "card")).toBe("thermo");
    expect(surfaceDesign(changed, "card")).toEqual(surfaceDesign(PRESETS.d.config, "card"));
  });

  it("viser bare valgene som betyr noe", () => {
    expect(relevantSettings({}, "card")).toEqual(["card_form"]);
    expect(relevantSettings(PRESETS.a.config, "card")).not.toContain("card_segments");
    expect(relevantSettings(PRESETS.b.config, "card")).toContain("card_segments");
  });
});

describe("lesingen av en skår", () => {
  it("har de samme grensene som resten av appen", () => {
    expect(BAND_STARTS).toEqual([40, 65]);
    expect(BANDS.map(({ label }) => label)).toEqual(["Lav", "Middels", "God"]);
  });

  it("skiller manglende fra 0", () => {
    expect(readScore("health", undefined, design)).toMatchObject({
      value: null,
      spoken: "Helse: ikke vurdert",
    });
    expect(readScore("health", score(0, 0.6), design)).toMatchObject({ value: 0, flagged: false });
  });

  it("viser svakt grunnlag uten å endre skåren", () => {
    const [weak, strong] = [score(88, 0.3), score(88, 0.9)].map((item) =>
      readScore("health", item, design),
    );
    expect(weak).toMatchObject({ value: 88, flagged: true, basisLabel: "Svakt grunnlag" });
    expect(strong).toMatchObject({ value: 88, flagged: false });
    expect(weak!.colors).toEqual(strong!.colors);
  });

  it("gir en foreløpig skår ingen skårfarge", () => {
    const low = readScore("health", score(10, 0.1), design).colors;
    expect(readScore("health", score(90, 0.1), design).colors).toEqual(low);
  });
});

describe("fargene", () => {
  const all = (palette: Palette) =>
    Array.from({ length: 101 }, (_, value) =>
      colorsAt(value, scoreState(score(value, 1)).band, {
        palette,
        steps: "smooth",
        saturation: 100,
      }),
    );
  it.each(Object.keys(PALETTES) as Palette[])("%s: tall og ord er lesbare", (palette) => {
    for (const { ink } of all(palette)) {
      expect(contrast(ink, PAGE)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(ink, PAPER)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("den dypere skalaen er tydelig nok som grafikk", () => {
    for (const { solid } of all("deep")) expect(contrast(solid, PAPER)).toBeGreaterThanOrEqual(3);
  });
});

describe("de tenkte skårene", () => {
  it("regner etikken med appens formel og lar den mangle når en del mangler", () => {
    const [good] = SCENARIOS;
    // 100 · 0,92^0,30 · 0,88^0,35 · 1^0,35
    expect(ethicsOf(good!.first).value).toBeCloseTo(93.26, 1);
    const missing = SCENARIOS.find(({ id }) => id === "en-mangler")!;
    expect(demoScores(missing.first).map(({ dimension }) => dimension)).toEqual([
      "health",
      "environment",
    ]);
  });

  it("deler som til sammen gir skåren", () => {
    for (const value of [0, 12, 40, 58, 91, 100]) {
      for (const dimension of ["health", "environment"] as const) {
        const sum = partsOf(dimension, value).reduce(
          (total, part) => total + part.value! * part.weight!,
          0,
        );
        expect(sum, `${dimension} ${value}`).toBeCloseTo(value, 1);
      }
      const root = partsOf("welfare", value).reduce(
        (total, part) => total + part.weight! * Math.sqrt(part.value! / 100),
        0,
      );
      expect(100 * root ** 2, `dyrevelferd ${value}`).toBeCloseTo(value, 1);
    }
  });

  it("er merket som eksempeldata", () => {
    for (const { first } of SCENARIOS) {
      for (const item of demoScores(first)) expect(item.isExampleData).toBe(true);
    }
  });
});

describe("«Hvorfor?»", () => {
  const factor = (label: string, value: number | undefined, weight: number) => ({
    label,
    value,
    weight,
    contribution: 0,
    evidenceIds: [],
  });
  it("setter det som trekker mest ned, øverst", () => {
    // 0,5 · 30 = 15 poeng ned mot 0,1 · 80 = 8, selv om den siste har lavest tall.
    const { ranked, heaviest } = rankFactors("health", [
      factor("lett", 20, 0.1),
      factor("tung", 70, 0.5),
      factor("mangler", undefined, 0.4),
    ]);
    expect(ranked.map(({ label }) => label)).toEqual(["tung", "lett"]);
    expect(heaviest?.label).toBe("tung");
  });
  it("oppgir andelen av delene som finnes, når en del mangler", () => {
    const factors = [factor("a", 50, 0.35), factor("b", 70, 0.3), factor("c", undefined, 0.35)];
    // 35 av 65 = 54 %, ikke 35 %. Kaloriandelen i dyrevelferd er den samme uansett.
    expect(shareOf("health", factors[0]!, factors)).toBeCloseTo(0.538, 3);
    expect(shareOf("welfare", factors[0]!, factors)).toBe(0.35);
  });
  it("peker ikke ut noe når delene er nesten like", () => {
    expect(rankFactors("health", [factor("a", 60, 0.5), factor("b", 62, 0.5)]).heaviest).toBeNull();
  });
});

it("legger ikoner som ligger tett, i hver sin rad", () => {
  expect(lanes([50, 52, 80, null, 54], 7)).toEqual([0, 1, 0, 0, 2]);
});
