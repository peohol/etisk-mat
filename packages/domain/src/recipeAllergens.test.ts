import { describe, expect, it } from "vitest";
import type { Ingredient, IngredientCategory } from "./ingredient";
import {
  allergenNotesNb,
  mayContainAnyAllergen,
  recipeAllergensOf,
  type RecipeAllergenItem,
} from "./recipeAllergens";

const item = (
  canonicalName: string,
  category: IngredientCategory = "annet",
  extra: Partial<Pick<Ingredient, "allergens" | "animalOrigin">> = {},
): RecipeAllergenItem => ({
  name: canonicalName,
  ingredient: { canonicalName, category, ...extra },
});

describe("recipeAllergensOf (#722)", () => {
  it("loff har sikkert gluten, og melk, soya, egg og sesam varierer (Kunnskaps telling)", () => {
    expect(recipeAllergensOf([item("Tomat", "grønnsak"), item("Loff", "korn")])).toEqual({
      certain: ["gluten"],
      varying: [{ name: "loff", allergens: ["melk", "soya", "egg", "sesam"] }],
      unknown: [],
    });
  });

  it("det retten uansett inneholder, gjentas ikke som forbehold", () => {
    const { certain, varying } = recipeAllergensOf([item("Loff", "korn"), item("Smør", "meieri")]);
    expect(certain).toEqual(["gluten", "melk"]);
    expect(varying).toEqual([{ name: "loff", allergens: ["soya", "egg", "sesam"] }]);
  });

  it.each([
    "Krydderblanding til stekt ris",
    "Grønnsaksbuljong",
    "Plantebasert middagsdeig",
    "Pesto",
    "Fersk pasta",
    "Husets saus",
    "Tacokrydder",
    "Pizzakrydder, kjøpt",
  ])("%s har ukjent innhold", (name) => {
    expect(recipeAllergensOf([item(name)]).unknown).toEqual([name.toLowerCase()]);
  });

  it.each<[string, IngredientCategory]>([
    ["Kremfløte", "meieri"],
    ["Pasta", "korn"],
    ["Pitabrød", "korn"],
    ["Italiensk krydder", "krydder_urter"],
    ["Tomatpuré", "grønnsak"],
  ])("%s (%s) får ikke noe forbehold", (name, category) => {
    const { varying, unknown } = recipeAllergensOf([item(name, category)]);
    expect({ varying, unknown }).toEqual({ varying: [], unknown: [] });
  });

  it.each<[string, readonly string[], readonly string[]]>([
    ["Tamari", ["soya"], []],
    ["Teriyakisaus", ["soya"], ["gluten"]],
    ["Hoisinsaus", ["soya"], ["gluten"]],
    ["Skalldyr", ["skalldyr"], []],
    ["Nutella", ["soya", "melk", "nøtter"], []],
  ])("%s har kjente allergener", (name, expectedCertain, expectedVarying) => {
    const result = recipeAllergensOf([item(name, "sauser_smakstilsetninger")]);
    expect([...result.certain].sort()).toEqual([...expectedCertain].sort());
    expect(result.varying.flatMap((v) => v.allergens)).toEqual(expectedVarying);
    expect(result.unknown).toEqual([]);
  });

  it("vegansk loff har verken melk eller egg", () => {
    expect(recipeAllergensOf([item("Vegansk loff", "korn")]).varying).toEqual([
      { name: "vegansk loff", allergens: ["soya", "sesam"] },
    ]);
  });

  it("en eksplisitt allergenvurdering er fasit", () => {
    expect(recipeAllergensOf([item("Loff", "korn", { allergens: ["gluten"] })])).toEqual({
      certain: ["gluten"],
      varying: [],
      unknown: [],
    });
  });

  it("et nytt navn skjuler ikke usikkerheten, og en ukjent ingrediens har ukjent innhold", () => {
    const renamed = {
      ...item("Skiver", "korn"),
      imported: { canonicalName: "Loff", category: "korn" as const },
    };
    expect(recipeAllergensOf([renamed]).varying[0]?.name).toBe("skiver");
    expect(recipeAllergensOf([{ name: "ing-borte" }]).unknown).toEqual(["ing-borte"]);
  });
});

describe("mayContainAnyAllergen", () => {
  const bread = recipeAllergensOf([item("Loff", "korn")]);
  const spice = recipeAllergensOf([item("Krydderblanding til stekt ris")]);

  it("loff er utrygt for melk, soya, egg, sesam og gluten, men ikke for fisk", () => {
    for (const allergen of ["melk", "soya", "egg", "sesam", "gluten"] as const)
      expect(mayContainAnyAllergen(bread, [allergen])).toBe(true);
    expect(mayContainAnyAllergen(bread, ["fisk"])).toBe(false);
  });

  it("ukjent innhold er utrygt for alle, men ingenting skjules uten et valg", () => {
    expect(mayContainAnyAllergen(spice, ["lupin"])).toBe(true);
    expect(mayContainAnyAllergen(spice, [])).toBe(false);
  });
});

describe("allergenNotesNb", () => {
  it("bruker Kunnskaps tekster", () => {
    const allergens = recipeAllergensOf([
      item("Loff", "korn"),
      item("Krydderblanding til stekt ris"),
    ]);
    expect(allergenNotesNb(allergens)).toEqual([
      {
        label: "Varierer mellom merker",
        text: "Noen typer loff inneholder melk, soya, egg eller sesam. Sjekk pakken.",
      },
      {
        label: "Ukjent innhold",
        text: "Vi vet ikke hvilke allergener krydderblanding til stekt ris inneholder. Sjekk pakken.",
      },
    ]);
  });
});
