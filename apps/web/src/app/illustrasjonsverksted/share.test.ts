import { describe, expect, it } from "vitest";
import { presetSetup, PRESET_IDS, type Setup } from "./presets";
import { parseConfig, resolveSpot, withAll, withoutSpot, withSpot } from "./settings";
import { decodeSetups, describeSetup, encodeSetup, shareUrl } from "./share";
import { SITUATION_IDS, SITUATIONS } from "./situations";
import { freeName } from "./store";

const mine = presetSetup("mine");
const changed: Setup = {
  ...mine,
  name: "Søndag på hytta",
  config: withSpot(withAll(mine.config, { family: "c", saturation: 80 }), "sok", {
    family: "b",
    size: 96,
    place: "beside",
  }),
};
const code = (value: unknown) => `ill1.${Buffer.from(JSON.stringify(value)).toString("base64url")}`;

describe("deling", () => {
  it.each([...PRESET_IDS.map(presetSetup), changed])("bevarer hele oppsettet", (setup) => {
    expect(decodeSetups(encodeSetup(setup))).toEqual([setup]);
  });

  it("finner koden i en lenke og i teksten som kopieres", () => {
    expect(decodeSetups(shareUrl(changed, "https://eksempel.no"))).toEqual([changed]);
    const both = `${describeSetup(changed)}\n\n${describeSetup(presetSetup("c"))}`;
    expect(decodeSetups(both)).toEqual([changed, presetSetup("c")]);
  });

  it("hopper over ødelagte koder og ugyldige verdier", () => {
    expect(decodeSetups("ill1.abc")).toEqual([]);
    expect(decodeSetups(code({ base: "finnes-ikke" }))).toEqual([]);
    const [setup] = decodeSetups(
      code({
        base: "d",
        config: { all: { scale: 9000, family: "b" }, spots: { ukjent: {}, sok: { size: "stor" } } },
      }),
    );
    expect(setup?.config).toEqual({ all: { family: "b" }, spots: {} });
  });

  it("beskriver hvert sted med mål, så det kan bygges uten skjermbilder", () => {
    const text = describeSetup(changed);
    for (const id of SITUATION_IDS) expect(text).toContain(`- ${SITUATIONS[id].label}: `);
    expect(text).toContain(
      "Søk uten treff: B «Ingen søkeresultater», størrelse 96 px, plass Ved siden av",
    );
    expect(text).toContain("Tom måltidskalender: ingen illustrasjon, som i dag");
    expect(text).toContain("fargestyrke 80 %");
  });
});

describe("innstillinger", () => {
  it("lar et sted følge resten til det får et eget valg", () => {
    const start = parseConfig({});
    expect(resolveSpot(withAll(start, { family: "b" }), "feil").family).toBe("b");
    const own = withSpot(start, "feil", { family: "c" });
    expect(resolveSpot(withAll(own, { family: "b" }), "feil").family).toBe("c");
    expect(resolveSpot(withAll(withoutSpot(own, "feil"), { family: "b" }), "feil").family).toBe(
      "b",
    );
  });

  it("lagrer ikke et valg som er likt resten", () => {
    const start = parseConfig({});
    expect(withSpot(start, "feil", { family: resolveSpot(start, "feil").family })).toEqual(start);
    expect(withAll(withAll(start, { scale: 80 }), { scale: 100 })).toEqual(start);
  });

  it("finner et ledig navn", () => {
    expect(freeName("Søndag", ["Søndag", "Søndag 2"])).toBe("Søndag 3");
    expect(freeName("x".repeat(60), ["x".repeat(60)])).toHaveLength(60);
  });
});
