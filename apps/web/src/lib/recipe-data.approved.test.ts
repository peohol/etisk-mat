import { describe, expect, it, vi } from "vitest";
import type { Recipe, RecipeCategories } from "@etisk-mat/domain";
import type * as PublishedRecipes from "@/data/published-recipes";

/* En oppskrift redaktøren har publisert med overstyring, må ha serveringsrolle for å vises (#825). Kravet må være
   likt i oversikten og i veiledet matlaging, som henter oppskriftene hver sin vei. */

const approved = vi.hoisted(() => ["cand-med", "cand-uten", "cand-gammel", "cand-ny"]);

vi.mock("@/lib/supabase/recipe-review", () => ({
  loadRecipeReviewDecisions: async () =>
    approved.map((candidateId) => ({
      id: `beslutning-${candidateId}`,
      candidateId,
      decision: "approved",
      createdAt: "2026-12-26T00:00:00.000Z",
      updatedAt: "2026-12-26T00:00:00.000Z",
    })),
}));

vi.mock("@/data/published-recipes", async (importOriginal) => {
  const original = await importOriginal<typeof PublishedRecipes>();
  const [first, ...rest] = (await original.loadPublishedPipelineData()).recipes;
  const waiting = (
    id: string,
    servingRoles: RecipeCategories["servingRoles"],
    reworkStartedAt?: string,
  ) => ({
    candidateId: `cand-${id}`,
    versionStarts: reworkStartedAt ? { reworkStartedAt } : {},
    recipe: {
      ...first!,
      id: `recipe-${id}`,
      slug: id,
      status: "needs_review",
      categories: { meals: [], servingRoles, dishTypes: [] },
    } satisfies Recipe,
  });
  const reviewable = [
    waiting("med", ["hovedrett"]),
    waiting("uten", []),
    waiting("gammel", ["hovedrett"], "2026-12-27T00:00:00.000Z"),
    waiting("ny", ["hovedrett"], "2026-12-25T00:00:00.000Z"),
  ];
  return {
    ...original,
    loadPipelineReference: () => ({ ...original.loadPipelineReference(), reviewable }),
    loadPublishedPipelineData: async () => ({
      ...(await original.loadPublishedPipelineData()),
      recipes: rest,
      reviewable,
    }),
  };
});

const { publishedRecipes, publishedRecipeViews } = await import("./recipe-data");

describe("godkjente oppskrifter som venter på en ny kjøring", () => {
  it.each([
    ["oversikten og oppskriftssiden", publishedRecipeViews],
    ["veiledet matlaging", publishedRecipes],
  ])("vises i %s bare når de har serveringsrolle", async (_name, load) => {
    const slugs = (await load()).map(({ slug }) => slug);
    expect(slugs).toContain("med");
    expect(slugs).not.toContain("uten");
  });

  it.each([
    ["oversikten og oppskriftssiden", publishedRecipeViews],
    ["veiledet matlaging", publishedRecipes],
  ])("vises i %s bare når godkjenningen gjelder denne versjonen (#794)", async (_name, load) => {
    const slugs = (await load()).map(({ slug }) => slug);
    expect(slugs).toContain("ny");
    expect(slugs).not.toContain("gammel");
  });
});
