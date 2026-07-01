import { describe, expect, it } from "vitest";
import type { SubstitutableLine, SubstitutionRule } from "@etisk-mat/domain";
import {
  resolveGlobalSubstitutions,
  withGlobalSubstitutions,
  type GlobalSubstitutionView,
} from "./global-substitutions";

const NAMES: Record<string, string> = {
  "ing-havremelk": "Havredrikk",
  "ing-tofu": "Tofu",
};
const resolveName = (id: string) => NAMES[id] ?? id;

const lines: SubstitutableLine[] = [
  { ingredientId: "ing-melk", category: "meieri" },
  { ingredientId: "ing-kjott", category: "kjøtt" },
  { ingredientId: "ing-gulrot", category: "grønnsak" },
];

describe("resolveGlobalSubstitutions", () => {
  it("løser mål-navn og markerer kategori-treff", () => {
    const substitutions: SubstitutionRule[] = [
      { fromIngredientId: "ing-melk", toIngredientIds: ["ing-havremelk"] },
      { fromCategory: "kjøtt", toIngredientIds: ["ing-tofu"] },
    ];
    const byLine = resolveGlobalSubstitutions(lines, substitutions, resolveName);
    expect(byLine.get(0)).toEqual({
      toIngredientId: "ing-havremelk",
      toName: "Havredrikk",
      viaCategory: false,
    });
    expect(byLine.get(1)).toEqual({
      toIngredientId: "ing-tofu",
      toName: "Tofu",
      viaCategory: true,
    });
    expect(byLine.has(2)).toBe(false);
  });

  it("faller tilbake til id-en når navnet er ukjent", () => {
    const substitutions: SubstitutionRule[] = [
      { fromIngredientId: "ing-melk", toIngredientIds: ["ing-ukjent"] },
    ];
    const byLine = resolveGlobalSubstitutions(lines, substitutions, resolveName);
    expect(byLine.get(0)?.toName).toBe("ing-ukjent");
  });

  it("gir tom map uten regler", () => {
    expect(resolveGlobalSubstitutions(lines, undefined, resolveName).size).toBe(0);
  });
});

describe("withGlobalSubstitutions", () => {
  it("fester bytte per posisjon og lar andre linjer være urørt", () => {
    const byLine = new Map([
      [1, { toIngredientId: "ing-tofu", toName: "Tofu", viaCategory: true }],
    ]);
    const attachLines: Array<SubstitutableLine & { globalSubstitution?: GlobalSubstitutionView }> =
      lines.map((line) => ({ ...line }));
    const attached = withGlobalSubstitutions(attachLines, byLine);
    expect(attached[0]).not.toHaveProperty("globalSubstitution");
    expect(attached[1]?.globalSubstitution?.toName).toBe("Tofu");
  });
});
