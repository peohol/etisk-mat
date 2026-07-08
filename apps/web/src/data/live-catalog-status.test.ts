import { describe, expect, it } from "vitest";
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
  const allowlist = new Set(["recipe-1", "recipe-2", "recipe-3"]);
  const liveRecipeIds = new Set(["recipe-2"]);

  it("tar med publiserte + allowlistede oppskrifter som ikke er live ennå", () => {
    const result = selectPublishedNotLive(
      [candidate({ id: "cand-1", recipeId: "recipe-1", sourceTitle: "Rett 1" })],
      allowlist,
      liveRecipeIds,
    );
    expect(result).toEqual([{ candidateId: "cand-1", title: "Rett 1" }]);
  });

  it("utelater oppskrifter som allerede er live", () => {
    const result = selectPublishedNotLive(
      [candidate({ id: "cand-2", recipeId: "recipe-2" })],
      allowlist,
      liveRecipeIds,
    );
    expect(result).toEqual([]);
  });

  it("utelater publiserte oppskrifter som ikke er allowlistet", () => {
    const result = selectPublishedNotLive(
      [candidate({ id: "cand-x", recipeId: "recipe-ukjent" })],
      allowlist,
      liveRecipeIds,
    );
    expect(result).toEqual([]);
  });

  it("utelater kandidater som ikke er published", () => {
    const result = selectPublishedNotLive(
      [candidate({ id: "cand-3", recipeId: "recipe-3", status: "needs_review" })],
      allowlist,
      liveRecipeIds,
    );
    expect(result).toEqual([]);
  });

  it("faller tilbake til recipeId når tittel mangler", () => {
    const result = selectPublishedNotLive(
      [candidate({ id: "cand-3", recipeId: "recipe-3", sourceTitle: undefined })],
      allowlist,
      liveRecipeIds,
    );
    expect(result).toEqual([{ candidateId: "cand-3", title: "recipe-3" }]);
  });
});
