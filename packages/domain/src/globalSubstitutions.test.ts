import { describe, expect, it } from "vitest";
import { applyGlobalSubstitutions, type SubstitutableLine } from "./globalSubstitutions";
import { IngredientPreferences } from "./ingredientPreferences";

const lines: SubstitutableLine[] = [
  { ingredientId: "ing-kjott", category: "kjøtt" },
  { ingredientId: "ing-gulrot", category: "grønnsak" },
  { ingredientId: "ing-melk", category: "meieri" },
];

describe("applyGlobalSubstitutions", () => {
  it("returnerer ingenting uten regler", () => {
    expect(applyGlobalSubstitutions({ lines })).toEqual([]);
    expect(applyGlobalSubstitutions({ lines, substitutions: [] })).toEqual([]);
  });

  it("anvender en kategori-regel på alle linjer i kategorien", () => {
    const prefs = IngredientPreferences.parse({
      substitutions: [{ fromCategory: "kjøtt", toIngredientIds: ["ing-tofu", "ing-bonner"] }],
    });
    const result = applyGlobalSubstitutions({ lines, substitutions: prefs.substitutions });
    expect(result).toEqual([
      {
        lineIndex: 0,
        fromIngredientId: "ing-kjott",
        toIngredientId: "ing-tofu",
        viaCategory: true,
      },
    ]);
  });

  it("anvender en eksakt ingrediens-regel (ingen tilgjengelighets-krav)", () => {
    const prefs = IngredientPreferences.parse({
      substitutions: [{ fromIngredientId: "ing-melk", toIngredientIds: ["ing-havremelk"] }],
    });
    const result = applyGlobalSubstitutions({ lines, substitutions: prefs.substitutions });
    expect(result).toEqual([
      {
        lineIndex: 2,
        fromIngredientId: "ing-melk",
        toIngredientId: "ing-havremelk",
        viaCategory: false,
      },
    ]);
  });

  it("lar en eksakt ingrediens-regel vinne over en kategori-regel på samme linje", () => {
    const prefs = IngredientPreferences.parse({
      substitutions: [
        { fromCategory: "kjøtt", toIngredientIds: ["ing-tofu"] },
        { fromIngredientId: "ing-kjott", toIngredientIds: ["ing-kylling"] },
      ],
    });
    const result = applyGlobalSubstitutions({ lines, substitutions: prefs.substitutions });
    expect(result).toEqual([
      {
        lineIndex: 0,
        fromIngredientId: "ing-kjott",
        toIngredientId: "ing-kylling",
        viaCategory: false,
      },
    ]);
  });

  it("velger første alternativ som er forskjellig fra kilden (ingen no-op-bytte)", () => {
    const prefs = IngredientPreferences.parse({
      substitutions: [
        { fromIngredientId: "ing-melk", toIngredientIds: ["ing-melk", "ing-soyamelk"] },
      ],
    });
    const result = applyGlobalSubstitutions({ lines, substitutions: prefs.substitutions });
    expect(result).toEqual([
      {
        lineIndex: 2,
        fromIngredientId: "ing-melk",
        toIngredientId: "ing-soyamelk",
        viaCategory: false,
      },
    ]);
  });

  it("utelater en regel som bare peker på seg selv", () => {
    const prefs = IngredientPreferences.parse({
      substitutions: [{ fromIngredientId: "ing-melk", toIngredientIds: ["ing-melk"] }],
    });
    expect(applyGlobalSubstitutions({ lines, substitutions: prefs.substitutions })).toEqual([]);
  });

  it("bruker første regel i rekkefølgen ved flere matchende kategori-regler", () => {
    const prefs = IngredientPreferences.parse({
      substitutions: [
        { fromCategory: "kjøtt", toIngredientIds: ["ing-tofu"] },
        { fromCategory: "kjøtt", toIngredientIds: ["ing-bonner"] },
      ],
    });
    const result = applyGlobalSubstitutions({ lines, substitutions: prefs.substitutions });
    expect(result[0]?.toIngredientId).toBe("ing-tofu");
  });
});
