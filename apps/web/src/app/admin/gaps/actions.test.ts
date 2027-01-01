import { beforeEach, describe, expect, it, vi } from "vitest";
import { showNewVersions, showReadyRecipes } from "./actions";

const { project, redirect, ready, versions } = vi.hoisted(() => ({
  project: vi.fn(),
  redirect: vi.fn(),
  ready: vi.fn(),
  versions: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/lib/supabase/admin-auth", () => ({ assertAdminAction: vi.fn() }));
vi.mock("@/lib/live-projection", () => ({ openLiveProjector: () => project }));
vi.mock("@/data/new-recipe-versions", () => ({ loadNewVersions: versions }));
vi.mock("@/data/ready-for-catalog", () => ({
  loadRecipesNotLive: async () => ({ ready: ready() }),
}));

const recipes = (...ids: string[]) => ids.map((recipeId) => ({ recipeId }));
/** Skjemaet slik siden sendte det. */
function seen(...ids: string[]): FormData {
  const form = new FormData();
  for (const id of ids) form.append("oppskrift", id);
  return form;
}
const shown = () => project.mock.calls.map(([{ id }]) => id);

describe("å vise alle oppskriftene i en liste", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    project.mockResolvedValue("live_ok");
  });

  it("viser bare dem som sto i lista og fortsatt er klare", async () => {
    ready.mockReturnValue(recipes("suppe", "ny-siden-sist"));
    await showReadyRecipes(seen("suppe", "ikke-klar-lenger"));
    expect(shown()).toEqual(["suppe"]);
    expect(redirect).toHaveBeenCalledWith(
      "/admin/gaps?liste=nye&vist=1&feilet=0&avbrutt=0&gjenstar=0",
    );
  });

  it("gjelder også nye versjoner, og viser ingenting uten en liste", async () => {
    versions.mockResolvedValue(recipes("falafel", "tzatziki"));
    await showNewVersions(seen("tzatziki"));
    expect(shown()).toEqual(["tzatziki"]);
    await showNewVersions(seen());
    expect(project).toHaveBeenCalledTimes(1);
  });

  it("stopper ikke på en feil, og sier hvor mange som gjenstår når tiden er ute", async () => {
    ready.mockReturnValue(recipes("a", "b", "c", "d"));
    const now = vi.spyOn(Date, "now").mockReturnValue(0);
    project.mockResolvedValueOnce("live_blocked_data").mockImplementationOnce(async () => {
      now.mockReturnValue(60_000);
      return "live_ok";
    });
    await showReadyRecipes(seen("a", "b", "c", "d"));
    expect(redirect).toHaveBeenCalledWith(
      "/admin/gaps?liste=nye&vist=1&feilet=1&avbrutt=0&gjenstar=2",
    );
    now.mockRestore();
  });
});
