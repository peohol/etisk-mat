import { describe, expect, it } from "vitest";
import type { CatalogReadinessLookup } from "@etisk-mat/repository";
import { selectPublishedNotLive } from "./live-catalog-status";
import type { PipelineCandidateView } from "./pipeline-admin";

function candidate(overrides: Partial<PipelineCandidateView>): PipelineCandidateView {
  return {
    id: "cand-1",
    status: "published",
    sourceUrl: "https://example.com",
    recipeId: "recipe-1",
    ...overrides,
  };
}

describe("selectPublishedNotLive", () => {
  // recipe-3 er klar selv, men bruker recipe-4, som er holdt tilbake (#775).
  const catalog: CatalogReadinessLookup = {
    readinessOf: (id) =>
      id === "recipe-1" || id === "recipe-2"
        ? { status: "ready", recipeIds: [id] }
        : id === "recipe-3"
          ? { status: "waiting_for_sub_recipe", waitingFor: ["recipe-4"] }
          : { status: "not_allowlisted" },
    titleOf: (id) => (id === "recipe-4" ? "Pico de gallo" : id === "recipe-1" ? "Rett 1" : id),
  };
  const liveRecipeIds = new Set(["recipe-2"]);

  it("tar med publiserte + allowlistede oppskrifter som ikke er live ennå", () => {
    const result = selectPublishedNotLive(
      [candidate({ id: "cand-1", recipeId: "recipe-1", sourceTitle: "Cookbook:Dish 1" })],
      catalog,
      liveRecipeIds,
    );
    expect(result).toEqual([
      { candidateId: "cand-1", recipeId: "recipe-1", title: "Rett 1", waitingFor: [] },
    ]);
  });

  it("utelater oppskrifter som allerede er live", () => {
    const result = selectPublishedNotLive(
      [candidate({ id: "cand-2", recipeId: "recipe-2" })],
      catalog,
      liveRecipeIds,
    );
    expect(result).toEqual([]);
  });

  it("utelater publiserte oppskrifter som ikke er allowlistet", () => {
    const result = selectPublishedNotLive(
      [candidate({ id: "cand-x", recipeId: "recipe-ukjent" })],
      catalog,
      liveRecipeIds,
    );
    expect(result).toEqual([]);
  });

  it("utelater kandidater som ikke er published", () => {
    const result = selectPublishedNotLive(
      [candidate({ id: "cand-3", recipeId: "recipe-3", status: "needs_review" })],
      catalog,
      liveRecipeIds,
    );
    expect(result).toEqual([]);
  });

  it("sier hvilken underoppskrift en rett venter på", () => {
    const [waiting] = selectPublishedNotLive(
      [candidate({ id: "cand-3", recipeId: "recipe-3" })],
      catalog,
      liveRecipeIds,
    );
    expect(waiting?.waitingFor).toEqual(["Pico de gallo"]);
  });
});
