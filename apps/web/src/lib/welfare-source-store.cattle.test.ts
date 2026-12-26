import { beforeEach, describe, expect, it, vi } from "vitest";
import { INGREDIENT_WELFARE_SOURCES } from "@etisk-mat/impact";
import { knownIngredient } from "@/data/ingredient-catalogue";

vi.mock("server-only", () => ({}));

const upsert = vi.fn();
vi.mock("@/lib/supabase/ingredient-welfare-source", () => ({
  getIngredientWelfareSourceRepository: () => ({ upsert }),
}));

const { storeWelfareSource, welfareSourceIneligibility } = await import("./welfare-source-store");

const BEEF = "ing-oksekjott";
const MILK = "ing-mvt-melk";

describe("kjøtt og melk fra storfe har hver sin vurdering (#760)", () => {
  beforeEach(() => upsert.mockReset());

  it.each([
    [BEEF, "storfe"],
    [MILK, "melkeku"],
  ])("%s lagres som %s", async (ingredientId, sourceAnimal) => {
    expect(welfareSourceIneligibility(ingredientId)).toBeNull();
    expect(await storeWelfareSource({ ingredientId, sourceAnimal, rationale: "Storfe." })).toEqual({
      ok: true,
      sourceAnimal,
    });
  });

  it.each([
    [BEEF, "melkeku"],
    ["ing-svinekjott", "melkeku"],
    [MILK, "storfe"],
  ])("%s lagres ikke som %s", async (ingredientId, sourceAnimal) => {
    expect(
      await storeWelfareSource({ ingredientId, sourceAnimal, rationale: "Feil dyr." }),
    ).toMatchObject({ ok: false, code: "invalid_lookup" });
    expect(upsert).not.toHaveBeenCalled();
  });

  it("ingen kjøttvare i den innsjekkede lista har melkeku", () => {
    const wrong = INGREDIENT_WELFARE_SOURCES.filter(
      ({ ingredientId, sourceAnimal }) =>
        sourceAnimal === "melkeku" && knownIngredient(ingredientId)?.category === "kjøtt",
    );
    expect(wrong).toEqual([]);
  });
});
