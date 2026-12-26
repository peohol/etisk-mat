import { describe, expect, it } from "vitest";
import { mergeApprovedReviewableViews } from "./recipe-data";
import type { RecipeView } from "./recipe-data";

/** Minimal RecipeView-stubbe – funksjonen bruker bare id, slug og serveringsrolle. */
function view(id: string, slug = id, servingRoles = ["hovedrett"]): RecipeView {
  return {
    id,
    slug,
    categories: { meals: [], servingRoles, dishTypes: [] },
  } as unknown as RecipeView;
}

const published = [view("recipe-1"), view("recipe-2")];
const reviewable = new Map<string, RecipeView>([
  ["cand-a", view("recipe-3")],
  ["cand-b", view("recipe-4")],
]);

describe("mergeApprovedReviewableViews", () => {
  it("returnerer kun de innbakte når ingenting er godkjent", () => {
    const out = mergeApprovedReviewableViews(published, reviewable, new Set());
    expect(out.map((v) => v.id)).toEqual(["recipe-1", "recipe-2"]);
  });

  it("legger til godkjente needs_review-oppskrifter", () => {
    const out = mergeApprovedReviewableViews(published, reviewable, new Set(["cand-a"]));
    expect(out.map((v) => v.id)).toEqual(["recipe-1", "recipe-2", "recipe-3"]);
  });

  it("tar bare med godkjente, ikke alle reviewable", () => {
    const out = mergeApprovedReviewableViews(published, reviewable, new Set(["cand-b"]));
    expect(out.map((v) => v.id)).toEqual(["recipe-1", "recipe-2", "recipe-4"]);
  });

  it("dedupliserer på oppskrift-id (innbakt vinner)", () => {
    const dupReviewable = new Map<string, RecipeView>([["cand-x", view("recipe-1")]]);
    const out = mergeApprovedReviewableViews(published, dupReviewable, new Set(["cand-x"]));
    expect(out.map((v) => v.id)).toEqual(["recipe-1", "recipe-2"]);
  });

  it("viser ikke en godkjent oppskrift uten serveringsrolle (#825)", () => {
    const noRole = new Map([["cand-x", view("recipe-5", "recipe-5", [])]]);
    const out = mergeApprovedReviewableViews(published, noRole, new Set(["cand-x"]));
    expect(out).toEqual(published);
  });

  it("dedupliserer også på slug (ingen duplikatkort/kolliderende nøkler)", () => {
    const slugClash = new Map<string, RecipeView>([["cand-y", view("recipe-9", "recipe-1")]]);
    const out = mergeApprovedReviewableViews(published, slugClash, new Set(["cand-y"]));
    expect(out.map((v) => v.id)).toEqual(["recipe-1", "recipe-2"]);
  });
});
