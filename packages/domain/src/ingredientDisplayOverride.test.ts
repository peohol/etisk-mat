import { describe, expect, it } from "vitest";
import type { Ingredient } from "./ingredient";
import {
  IngredientDisplayOverride,
  applyIngredientDisplayOverride,
  indexIngredientDisplayOverrides,
  isCategoryCorrection,
} from "./ingredientDisplayOverride";

const baseIngredient: Ingredient = {
  id: "ing-mvt-melk",
  canonicalName: "Melk, lettmelk 1,0 %",
  slug: "melk-lettmelk",
  category: "meieri",
  evidenceIds: [],
  status: "draft",
  isExampleData: false,
  createdAt: "2026-07-05T00:00:00.000Z",
  updatedAt: "2026-07-05T00:00:00.000Z",
};

describe("IngredientDisplayOverride (ADR 0152-mønster)", () => {
  it("godtar overlegg med bare navn, bare kategori, eller begge", () => {
    expect(
      IngredientDisplayOverride.safeParse({ ingredientId: "ing-mvt-melk", displayName: "Lettmelk" })
        .success,
    ).toBe(true);
    expect(
      IngredientDisplayOverride.safeParse({ ingredientId: "ing-mvt-melk", category: "meieri" })
        .success,
    ).toBe(true);
    expect(
      IngredientDisplayOverride.safeParse({
        ingredientId: "ing-mvt-melk",
        displayName: "Lettmelk",
        category: "meieri",
      }).success,
    ).toBe(true);
  });

  it("avviser et tomt overlegg (verken navn eller kategori)", () => {
    expect(IngredientDisplayOverride.safeParse({ ingredientId: "ing-mvt-melk" }).success).toBe(
      false,
    );
  });

  it("avviser en ukjent kategori (bundet til IngredientCategory-vokabularet)", () => {
    expect(
      IngredientDisplayOverride.safeParse({ ingredientId: "ing-mvt-melk", category: "drikke" })
        .success,
    ).toBe(false);
  });

  it("avviser et tomt visningsnavn", () => {
    expect(
      IngredientDisplayOverride.safeParse({ ingredientId: "ing-mvt-melk", displayName: "" })
        .success,
    ).toBe(false);
  });
});

describe("applyIngredientDisplayOverride", () => {
  it("overstyrer navn og/eller kategori, men aldri slug eller øvrige felter", () => {
    const renamed = applyIngredientDisplayOverride(baseIngredient, {
      ingredientId: "ing-mvt-melk",
      displayName: "Lettmelk",
    });
    expect(renamed.canonicalName).toBe("Lettmelk");
    expect(renamed.category).toBe("meieri");
    expect(renamed.slug).toBe("melk-lettmelk");

    const plant: Ingredient = { ...baseIngredient, category: "annet" };
    const recategorised = applyIngredientDisplayOverride(plant, {
      ingredientId: "ing-mvt-dill",
      category: "krydder_urter",
    });
    expect(recategorised.canonicalName).toBe("Melk, lettmelk 1,0 %");
    expect(recategorised.category).toBe("krydder_urter");
  });

  it("er en no-op uten overlegg og idempotent med samme overlegg", () => {
    expect(applyIngredientDisplayOverride(baseIngredient, undefined)).toBe(baseIngredient);
    const override = {
      ingredientId: "ing-mvt-melk",
      displayName: "Lettmelk",
      category: "annet" as const,
    };
    const once = applyIngredientDisplayOverride(baseIngredient, override);
    const twice = applyIngredientDisplayOverride(once, override);
    expect(twice).toEqual(once);
  });
});

describe("retting av kategori", () => {
  it("egg forblir egg (eget allergen), også med et eldre overlegg til meieri", () => {
    const egg: Ingredient = { ...baseIngredient, id: "ing-mvt-egg", category: "egg" };
    const shown = applyIngredientDisplayOverride(egg, {
      ingredientId: "ing-mvt-egg",
      displayName: "Egg",
      category: "meieri",
    });
    expect(shown).toMatchObject({ category: "egg", canonicalName: "Egg" });
    expect(isCategoryCorrection("egg", "meieri")).toBe(false);
    expect(isCategoryCorrection("annet", "krydder_urter")).toBe(true);
  });

  // Fasit: matinformasjonsforordningens melk/egg/fisk og hva som kommer fra dyr, skrevet for hånd.
  it.each([
    ["meieri", "annet"],
    ["meieri", "fett_olje"],
    ["meieri", "kjøtt"],
    ["kjøtt", "annet"],
    ["fisk_skalldyr", "tørrvarer_bakevarer"],
  ] as const)("%s kan ikke rettes til %s", (own, wanted) => {
    expect(isCategoryCorrection(own, wanted)).toBe(false);
    const shown = applyIngredientDisplayOverride(
      { ...baseIngredient, category: own },
      { ingredientId: baseIngredient.id, category: wanted },
    );
    expect(shown.category).toBe(own);
  });

  it("en plante kan rettes til en animalsk kategori, og egen kategori er alltid gyldig", () => {
    expect(isCategoryCorrection("annet", "meieri")).toBe(true);
    expect(isCategoryCorrection("meieri", "meieri")).toBe(true);
  });
});

describe("indexIngredientDisplayOverrides", () => {
  it("nøkler overleggene på ingrediens-id", () => {
    const index = indexIngredientDisplayOverrides([
      { ingredientId: "ing-mvt-melk", displayName: "Lettmelk" },
      { ingredientId: "ing-mvt-gulrot", category: "grønnsak" },
    ]);
    expect(index.get("ing-mvt-melk")?.displayName).toBe("Lettmelk");
    expect(index.get("ing-mvt-gulrot")?.category).toBe("grønnsak");
    expect(index.size).toBe(2);
  });
});
