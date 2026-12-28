import { describe, expect, it, vi } from "vitest";
import type { Ingredient } from "@etisk-mat/domain";
import { ingredientIdentity } from "@/data/ingredient-id-bridge";
import type * as PipelineReferenceModule from "@/data/pipeline-reference";
import { loadPipelineReference } from "@/data/pipeline-reference";

vi.mock("server-only", () => ({}));

/** Ingrediensene saken gjelder. */
const DRAFT_ONLY = vi.hoisted(() => ["ing-mvt-mais", "ing-mvt-reker", "ing-mvt-soyasaus"]);

// Saken gjelder ingredienser ingen publisert oppskrift bruker. De tas ut av indeksen her, så testen holder også
// når en oppskrift med en av dem blir publisert.
vi.mock("@/data/pipeline-reference", async (importOriginal) => {
  const original = await importOriginal<typeof PipelineReferenceModule>();
  return {
    ...original,
    loadPipelineReference: () => {
      const reference = original.loadPipelineReference();
      return {
        ...reference,
        recipeIngredientIds: reference.recipeIngredientIds.filter((id) => !DRAFT_ONLY.includes(id)),
      };
    },
  };
});

// Databaseradene slik de står i databasen: UUID som id, og importert kategori.
const ROWS = [
  { id: "3a0b732b-1674-5081-a685-478af3a05138", slug: "mais", canonicalName: "Mais" },
  { id: "de93002c-9876-587b-baa3-315d90f0e87d", slug: "reker", canonicalName: "Reker" },
  { id: "d76ab366-6477-56fb-a377-42d78ce7a69b", slug: "soyasaus", canonicalName: "Soyasaus" },
].map((row) => ({ ...row, category: "annet", status: "needs_review" }) as unknown as Ingredient);

vi.mock("@/data/live-ingredients", () => ({
  getLiveIngredients: async () => ({
    status: "ok",
    items: ROWS.map((row) => ({
      ingredient: { ...row, id: ingredientIdentity.canonicalIdForRow(row) },
      nutrition: {},
    })),
  }),
}));

const { createWebPricePort, loadPackageWeight } = await import("./gap-fill-price");

/** Prisene (kr/kg) er lest fra saken (#653), ikke regnet ut her. */
const CASES = [
  [DRAFT_ONLY[0]!, ROWS[0]!, 67.17],
  [DRAFT_ONLY[1]!, ROWS[1]!, 107.02],
  [DRAFT_ONLY[2]!, ROWS[2]!, 154.61],
] as const;

describe("prisoppslag for ingredienser som bare er brukt i en kladd (#653)", () => {
  it.each(CASES)(
    "%s finnes med id, databasens id og slug, og viser prisen",
    async (id, row, nok) => {
      // Forutsetningen for saken gjelder der oppslaget leser den.
      expect(loadPipelineReference().recipeIngredientIds).not.toContain(id);
      const port = createWebPricePort();
      for (const key of [id, row.id, row.slug]) {
        expect(await port.findIngredient(key), key).toMatchObject({ id, slug: row.slug });
      }
      expect((await port.currentPrice(row))?.nokPerKg).toBeCloseTo(nok, 2);
    },
  );
});

describe("vekten av en vanlig norsk pakke (ADR 0184 pkt. 12)", () => {
  // Fra det lagrede prisgrunnlaget: «Maiskorn 3x198g Eldorado», og «Reker i Lake», som ikke er merket hel
  // eller renset.
  it("én boks av en flerpakning veier 198 g", async () => {
    expect(
      await loadPackageWeight({ ingredientId: "ing-mvt-mais", countedUnit: "boks" }),
    ).toMatchObject({
      weight: { ok: true, grams: 198, kind: "contents" },
      product: { ean: "7311041000663" },
    });
  });

  it("vet vi ikke hvor mye som kan spises, gis ingen vekt", async () => {
    expect(
      await loadPackageWeight({ ingredientId: "ing-mvt-reker", countedUnit: "boks" }),
    ).toMatchObject({ weight: { ok: false, reason: "unknown_edible_share" } });
  });

  it("en ingrediens uten butikkpris gir ingen vekt", async () => {
    expect(
      await loadPackageWeight({ ingredientId: "ing-finnes-ikke", countedUnit: "pakke" }),
    ).toEqual({ weight: { ok: false, reason: "missing_price" }, product: null });
  });
});
