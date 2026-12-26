import { describe, expect, it, vi } from "vitest";
import type { Ingredient, IngredientReviewDecision } from "@etisk-mat/domain";

vi.mock("server-only", () => ({}));

const { loadCatalogueIngredientBySlug, mergeIngredientCatalogue } =
  await import("./ingredient-catalogue");
const { loadGapCatalogueIngredients } = await import("./published-ingredients");
const { loadPipelineReference } = await import("./published-recipes");

const ingredient = (id: string, extra: Partial<Ingredient> = {}): Ingredient =>
  ({
    id,
    slug: id.replace("ing-", ""),
    canonicalName: id,
    category: "annet",
    status: "draft",
    ...extra,
  }) as Ingredient;

const decision = (ingredientId: string, choice: IngredientReviewDecision["decision"]) =>
  ({ ingredientId, decision: choice }) as IngredientReviewDecision;

const merge = (
  databaseIngredients: Ingredient[],
  decisions: IngredientReviewDecision[] = [],
  resolveKnown: (id: string) => Ingredient | undefined = () => undefined,
) =>
  mergeIngredientCatalogue({
    catalogue: [ingredient("ing-tomat")],
    databaseIngredients,
    decisions,
    resolveKnown,
    isCorpusIngredient: (id) => id === "ing-korpus",
  }).map((item) => item.id);

describe("hvilke ingredienser katalogen viser (#608)", () => {
  it("et nytt utkast er bare i køen til det er godkjent som ny ingrediens", () => {
    const draft = ingredient("ing-ny");
    expect(merge([draft])).toEqual(["ing-tomat"]);
    expect(merge([draft], [decision("ing-ny", "rejected")])).toEqual(["ing-tomat"]);
    expect(merge([draft], [decision("ing-ny", "matched_existing")])).toEqual(["ing-tomat"]);
    expect(merge([draft], [decision("ing-ny", "approved_new")])).toEqual(["ing-tomat", "ing-ny"]);
  });

  it("ingredienser fra Matvaretabellen og ferdige databaserader trenger ingen beslutning", () => {
    const reviewed = ingredient("ing-fra-database", { status: "published" });
    expect(merge([ingredient("ing-korpus"), reviewed])).toEqual([
      "ing-tomat",
      "ing-korpus",
      "ing-fra-database",
    ]);
  });

  it("samme ingrediens eller samme lenke vises aldri to ganger", () => {
    const sameId = ingredient("ing-tomat", { canonicalName: "Fra databasen" });
    const sameSlug = ingredient("ing-korpus", { slug: "tomat" });
    expect(merge([sameId, sameSlug])).toEqual(["ing-tomat"]);
  });
});

describe("en ingrediens som bare låner bort vekt («Sennep» til dijonsennep, #718)", () => {
  const SENNEP = "ing-mvt-sennep";
  const measuredIds = async () => (await loadGapCatalogueIngredients()).map(({ id }) => id);

  it("har sin egen side, men måles ikke for hull", async () => {
    expect((await loadCatalogueIngredientBySlug("sennep"))?.id).toBe(SENNEP);
    expect(await measuredIds()).not.toContain(SENNEP);
  });

  it.each(["recipeIngredientIds", "pendingIngredientIds"] as const)(
    "måles når en oppskrift bruker den (%s)",
    async (field) => {
      const ids = loadPipelineReference()[field];
      ids.push(SENNEP);
      try {
        expect(await measuredIds()).toContain(SENNEP);
      } finally {
        ids.pop();
      }
    },
  );
});
