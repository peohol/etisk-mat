import { describe, expect, it } from "vitest";
import { unitOrder, withoutRedundantUnits } from "./nutrition-units";

const shown = (...units: string[]) =>
  withoutRedundantUnits(units.map((valueUnit) => ({ valueUnit }))).map((row) => row.valueUnit);

describe("næringsradene for en ingrediens", () => {
  it("viser vitamin A én gang, i RE når det finnes", () => {
    expect(shown("µg_vitamin_a_rae", "µg_vitamin_a_re")).toEqual(["µg_vitamin_a_re"]);
    expect(shown("µg_vitamin_a_rae")).toEqual(["µg_vitamin_a_rae"]);
  });

  it("viser sukker én gang, som totalt når det finnes", () => {
    expect(shown("g_sugar", "g_total_sugar")).toEqual(["g_total_sugar"]);
    expect(shown("g_sugar")).toEqual(["g_sugar"]);
  });

  it("setter energi først og ukjente enheter sist", () => {
    expect(
      ["ukjent", "g_sugar", "g_salt", "kcal"].sort((a, b) => unitOrder(a) - unitOrder(b)),
    ).toEqual(["kcal", "g_salt", "g_sugar", "ukjent"]);
  });
});
