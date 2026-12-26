import { describe, expect, it } from "vitest";
import type { Ingredient } from "@etisk-mat/domain";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { applyDisplayOverrides } from "./displayOverrides";
import { corpusIngredientIdentity } from "./ingredientLookup";

const toStorageId = createFixtureIdToUuidMapper();

function ingredient(id: string, slug: string, category: Ingredient["category"]): Ingredient {
  return {
    id,
    slug,
    canonicalName: slug,
    category,
    evidenceIds: [],
    status: "draft",
    isExampleData: false,
    createdAt: "2026-06-17T08:39:59.304Z",
    updatedAt: "2026-06-17T08:39:59.304Z",
  } as Ingredient;
}

describe("redaktørens overlegg i agent-API-et", () => {
  it("et overlegg på fil-id-en gjelder ingrediensen med UUID i databasen", () => {
    const vanilla = ingredient(
      toStorageId("ing-vaniljeekstrakt"),
      "vaniljeekstrakt",
      "krydder_urter",
    );
    const salt = ingredient(toStorageId("ing-mvt-salt"), "salt", "annet");
    const [withOverride, untouched] = applyDisplayOverrides(
      [vanilla, salt],
      [{ ingredientId: "ing-vaniljeekstrakt", category: "sauser_smakstilsetninger" }],
      corpusIngredientIdentity,
    );
    expect(withOverride?.category).toBe("sauser_smakstilsetninger");
    expect(withOverride?.canonicalName).toBe("vaniljeekstrakt");
    expect(untouched).toEqual(salt);
  });

  it("uten overlegg er listen uendret", () => {
    const salt = ingredient("ing-mvt-salt", "salt", "annet");
    expect(applyDisplayOverrides([salt], [], corpusIngredientIdentity)).toEqual([salt]);
  });
});
