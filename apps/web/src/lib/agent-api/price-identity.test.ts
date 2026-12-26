import { describe, expect, it, vi } from "vitest";
import type { Ingredient } from "@etisk-mat/domain";
import { ingredientIdentity } from "@/data/ingredient-id-bridge";
import { loadPipelineReference } from "@/data/pipeline-reference";

vi.mock("server-only", () => ({}));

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

const { createWebPricePort } = await import("./gap-fill-price");

/** Prisene (kr/kg) er lest fra saken (#653), ikke regnet ut her. */
const CASES = [
  ["ing-mvt-mais", ROWS[0]!, 67.17],
  ["ing-mvt-reker", ROWS[1]!, 107.02],
  ["ing-mvt-soyasaus", ROWS[2]!, 154.61],
] as const;

describe("prisoppslag for ingredienser som bare er brukt i en kladd (#653)", () => {
  it.each(CASES)(
    "%s finnes med id, databasens id og slug, og viser prisen",
    async (id, row, nok) => {
      // Forutsetningen for saken: ingen publisert oppskrift bruker ingrediensen.
      expect(loadPipelineReference().recipeIngredientIds).not.toContain(id);
      const port = createWebPricePort();
      for (const key of [id, row.id, row.slug]) {
        expect(await port.findIngredient(key), key).toMatchObject({ id, slug: row.slug });
      }
      expect((await port.currentPrice(row))?.nokPerKg).toBeCloseTo(nok, 2);
    },
  );
});
