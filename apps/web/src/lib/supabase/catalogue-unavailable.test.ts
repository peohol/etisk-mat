import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  configured: true,
  list: async (): Promise<unknown[]> => {
    throw new Error("connection refused");
  },
}));
vi.mock("./admin", () => ({ createSupabaseAdminClient: () => (db.configured ? {} : null) }));
vi.mock("@etisk-mat/repository", async (original) => {
  const repository = { fromSupabaseClient: () => ({ list: () => db.list() }) };
  return {
    ...(await original<typeof import("@etisk-mat/repository")>()),
    SupabaseRecipeRepository: repository,
    SupabaseRecipeAdminStateRepository: repository,
  };
});

import { loadFallbackRecipes } from "@/data/pipeline-corpus";
import { loadPublishedPipelineData } from "@/data/published-recipes";
import { CATALOGUE_UNAVAILABLE_DIGEST } from "./catalogue-unavailable";
import { loadRecipeAdminStates } from "./recipe-admin-state";

const unavailable = { digest: CATALOGUE_UNAVAILABLE_DIGEST };

beforeEach(() => {
  db.configured = true;
  vi.stubEnv("VERCEL", "");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("når databasen ikke svarer (#721)", () => {
  it("vises ingen oppskrifter fra filene, som også har dem som ikke er gjort synlige", async () => {
    expect(loadFallbackRecipes().map((recipe) => recipe.slug)).toContain("coleslaw");
    await expect(loadPublishedPipelineData()).rejects.toMatchObject(unavailable);
  });

  it("blir skjulte og slettede oppskrifter ikke synlige", async () => {
    await expect(loadRecipeAdminStates()).rejects.toMatchObject(unavailable);
  });

  it("regnes en database som ikke er satt opp på nettstedet, som en feil", async () => {
    db.configured = false;
    vi.stubEnv("VERCEL", "1");
    await expect(loadPublishedPipelineData()).rejects.toMatchObject(unavailable);
    await expect(loadRecipeAdminStates()).rejects.toMatchObject(unavailable);
  });
});

it("lokalt uten database vises hele korpuset", async () => {
  db.configured = false;
  expect((await loadPublishedPipelineData()).recipes).toEqual(loadFallbackRecipes());
  expect(await loadRecipeAdminStates()).toEqual([]);
});
