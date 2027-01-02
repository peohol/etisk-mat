import type { RecipeAdminState } from "@etisk-mat/domain";
import type * as PipelineReference from "@/data/pipeline-reference";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  isRecipeSlugVisible,
  loadRecipeVisibility,
  loadReplacedRecipeSlugs,
} from "./recipe-visibility";

const data = vi.hoisted(() => ({
  states: [] as unknown[],
  published: [] as { id: string; externalId?: string; slug: string }[],
  withdrawn: new Map<string, string>(),
}));
vi.mock("@/lib/supabase/recipe-admin-state", () => ({
  loadRecipeAdminStates: () => Promise.resolve(data.states),
}));
// `publishedRecipes` har også det redaktøren har godkjent uten at det er en rad i databasen.
vi.mock("@/lib/recipe-data", () => ({
  publishedRecipes: () => Promise.resolve(data.published),
  publishedRecipeViews: () => Promise.resolve([]),
}));
vi.mock("@/lib/search-data", () => ({ toRecipeListItem: vi.fn() }));
vi.mock("@/data/pipeline-reference", async (load) => {
  const actual = await load<typeof PipelineReference>();
  const reference = {
    ...actual.loadPipelineReference(),
    replacedRecipes: new Map([["recipe-ny", "gammel"]]),
    withdrawnRecipes: data.withdrawn,
  };
  return {
    loadPipelineReference: () => reference,
    replacedRecipeSlugs: (visible: Parameters<typeof actual.replacedRecipeSlugs>[0]) =>
      actual.replacedRecipeSlugs(visible, reference),
  };
});

const OLD = { id: "recipe-gammel", slug: "gammel" };
const NEW = { id: "uuid", externalId: "recipe-ny", slug: "ny" };
const NOW = "2027-01-02T12:00:00.000Z";
const hidden = (recipeSlug: string): RecipeAdminState => ({
  recipeSlug,
  state: "hidden",
  createdAt: NOW,
  updatedAt: NOW,
});
const shown = async () => {
  const index = await loadRecipeVisibility();
  const slugs = data.published.map(({ slug }) => slug);
  return {
    site: slugs.filter((slug) => isRecipeSlugVisible(slug, index)),
    replacedForAgents: [...(await loadReplacedRecipeSlugs())],
  };
};

describe("en ny oppskrift som erstatter en gammel (ADR 20270102-vftf)", () => {
  beforeEach(() => {
    data.states = [];
    data.withdrawn.clear();
    data.published = [OLD, NEW];
  });

  it("viser den gamle til den nye er synlig, og bytter dem da", async () => {
    data.published = [OLD];
    expect(await shown()).toEqual({ site: ["gammel"], replacedForAgents: [] });
    data.published = [OLD, NEW];
    expect(await shown()).toEqual({ site: ["ny"], replacedForAgents: ["gammel"] });
  });

  it("viser den gamle igjen når den nye skjules eller tas ut, også for agentene", async () => {
    data.states = [hidden("ny")];
    expect(await shown()).toEqual({ site: ["gammel"], replacedForAgents: [] });
    data.states = [];
    data.withdrawn.set("recipe-ny", "ny");
    expect(await shown()).toEqual({ site: ["gammel"], replacedForAgents: [] });
  });
});
