import { beforeEach, describe, expect, it, vi } from "vitest";
import { INGREDIENT_WELFARE_SOURCES } from "@etisk-mat/impact";
import { knownIngredient } from "@/data/ingredient-catalogue";
import { eligibleWelfareIngredientIds } from "@/data/welfare-source-eligibility";

vi.mock("server-only", () => ({}));

const upsert = vi.fn();
vi.mock("@/lib/supabase/ingredient-welfare-source", () => ({
  getIngredientWelfareSourceRepository: () => ({ upsert }),
}));

const { storeWelfareSource, welfareSourceIneligibility } = await import("./welfare-source-store");

const BEEF = "ing-oksekjott";
const PORK = "ing-svinekjott";

describe("storfe til kjøtt venter på egen velferdsrubrikk (#760)", () => {
  beforeEach(() => upsert.mockReset());

  it("hullet kan ikke fylles, men ingrediensen regnes fortsatt som et dyr alene", () => {
    expect(welfareSourceIneligibility(BEEF)).toMatch(/ingen egen vurdering/);
    // Holder retter med storfe tilbake (#756).
    expect(eligibleWelfareIngredientIds().has(BEEF)).toBe(true);
  });

  it.each(["melkeku", "gris"])("lagrer ikke %s for oksekjøtt", async (sourceAnimal) => {
    const result = await storeWelfareSource({ ingredientId: BEEF, sourceAnimal, rationale: "Ku." });
    expect(result).toMatchObject({ ok: false, code: "ineligible" });
    expect(upsert).not.toHaveBeenCalled();
  });

  it("melkeku avvises for alt kjøtt, mens riktig dyr fortsatt lagres", async () => {
    expect(welfareSourceIneligibility(PORK)).toBeNull();
    const input = { ingredientId: PORK, rationale: "Svinekjøtt kommer fra gris." };
    expect(await storeWelfareSource({ ...input, sourceAnimal: "melkeku" })).toMatchObject({
      ok: false,
      code: "invalid_lookup",
    });
    expect(upsert).not.toHaveBeenCalled();
    expect(await storeWelfareSource({ ...input, sourceAnimal: "gris" })).toEqual({
      ok: true,
      sourceAnimal: "gris",
    });
  });

  it("melkeku kan fortsatt lagres for melk", async () => {
    const result = await storeWelfareSource({
      ingredientId: "ing-mvt-melk",
      sourceAnimal: "melkeku",
      rationale: "Kumelk.",
    });
    expect(result).toEqual({ ok: true, sourceAnimal: "melkeku" });
  });

  it("ingen kjøttvare i den innsjekkede lista har melkeku", () => {
    const wrong = INGREDIENT_WELFARE_SOURCES.filter(
      ({ ingredientId, sourceAnimal }) =>
        sourceAnimal === "melkeku" && knownIngredient(ingredientId)?.category === "kjøtt",
    );
    expect(wrong).toEqual([]);
  });
});
