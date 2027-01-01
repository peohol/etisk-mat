import { beforeEach, describe, expect, it, vi } from "vitest";

const { project, visibility } = vi.hoisted(() => ({ project: vi.fn(), visibility: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({}) }));
vi.mock("@/lib/supabase/server", () => ({ getAuthenticatedUser: async () => null }));
vi.mock("@/data/pipeline-admin", () => ({ findPipelineDir: () => undefined }));
vi.mock("@/lib/recipe-visibility", async () => ({
  isRecipeSlugVisible: (await import("@etisk-mat/domain")).isRecipeSlugVisible,
  loadRecipeVisibility: visibility,
}));
vi.mock("@etisk-mat/repository", () => ({
  buildPublishedCorpusRepositoriesFromClient: () => ({}),
  createFixtureIdToUuidMapper: () => (id: string) => id,
  evaluateLiveProjectionGuard: () => ({ mode: "write", reasons: [] }),
  loadLiveCatalogAllowlist: () => new Set(),
  loadPipelineCorpus: () => ({ recipes: [], ingredientDrafts: [] }),
  loadCatalogReadiness: () => ({ slugOf: (id: string) => id.replace("recipe-", "") }),
  projectPublishedRecipe: project,
}));

const { openLiveProjector } = await import("./live-projection");

const show = (id: string) => {
  const projector = openLiveProjector();
  if (typeof projector === "string") throw new Error(projector);
  return projector({ id });
};

describe("å skrive en oppskrift til nettstedet", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    project.mockResolvedValue({ status: "ready", wrote: true, errors: [] });
  });

  it("sier ikke at en skjult eller slettet oppskrift er synlig, og skriver den ikke (#612)", async () => {
    visibility.mockResolvedValue({
      hidden: new Map([["suppe", "2027-01-01T00:00:00Z"]]),
      deleted: new Set(["egg"]),
    });
    expect(await show("recipe-suppe")).toBe("live_withdrawn");
    expect(await show("recipe-egg")).toBe("live_withdrawn");
    expect(project).not.toHaveBeenCalled();
    expect(await show("recipe-salat")).toBe("live_ok");
  });

  it("skriver ikke når det ikke lar seg lese hva som er skjult", async () => {
    visibility.mockRejectedValue(new Error("nede"));
    expect(await show("recipe-suppe")).toBe("live_error");
    expect(project).not.toHaveBeenCalled();
  });
});
