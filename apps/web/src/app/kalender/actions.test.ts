import type { PlannedDish } from "@etisk-mat/domain";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { todayInNorway } from "@/lib/meal-calendar/dates";
import type { MealCalendarStore } from "@/lib/meal-calendar/store";
import { markCooked } from "./actions";

const calendar = vi.hoisted(() => ({ find: vi.fn(), markCooked: vi.fn(), undoCooked: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/meal-calendar/server", () => ({ mealCalendar: async () => calendar }));
vi.mock("@/lib/meal-calendar/snapshot", () => ({
  recipeSnapshot: ({ id }: { id: string }) => ({ fingerprint: `avtrykk-${id}` }),
}));
vi.mock("@/lib/meal-calendar/store", () => ({ saveRecipeSnapshot: vi.fn() }));
vi.mock("@/lib/recipe-visibility", () => ({ loadVisibleRecipeViews: vi.fn() }));
vi.mock("@/lib/recipe-data", () => ({
  publishedRecipeViews: async () => [{ id: "rec-falafel" }, { id: "rec-pizza" }],
}));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({}) }));

const TODAY = todayInNorway();
const DISH: PlannedDish = {
  id: "00000000-0000-4000-8000-0000000000d1",
  date: TODAY,
  meal: "middag",
  recipeId: "rec-falafel",
  locked: false,
  cooked: null,
};
const COOKED = { id: "00000000-0000-4000-8000-0000000000c1", on: TODAY };

describe("«Ferdig!» gjelder retten brukeren lagde", () => {
  const {
    find,
    markCooked: save,
    undoCooked,
  } = vi.mocked(calendar as unknown as MealCalendarStore);

  beforeEach(() => {
    vi.resetAllMocks();
    save.mockResolvedValue(true);
  });

  it("registrerer den", async () => {
    find.mockResolvedValueOnce(DISH).mockResolvedValueOnce({ ...DISH, cooked: COOKED });
    expect(await markCooked(DISH.id, "rec-falafel", TODAY)).toMatchObject({ cookedId: COOKED.id });
    expect(save).toHaveBeenCalledWith(DISH.id, TODAY, "avtrykk-rec-falafel");
  });

  it("registrerer ingenting når retten er byttet ut på en annen enhet", async () => {
    find.mockResolvedValue({ ...DISH, recipeId: "rec-pizza" });
    expect(await markCooked(DISH.id, "rec-falafel", TODAY)).toEqual({
      error: expect.stringContaining("byttet ut"),
    });
    expect(save).not.toHaveBeenCalled();
  });

  it("tar registreringen tilbake når retten byttes ut akkurat da", async () => {
    find
      .mockResolvedValueOnce(DISH)
      .mockResolvedValueOnce({ ...DISH, recipeId: "rec-pizza", cooked: COOKED });
    expect(await markCooked(DISH.id, "rec-falafel", TODAY)).toEqual({
      error: expect.stringContaining("byttet ut"),
    });
    expect(undoCooked).toHaveBeenCalledWith(COOKED.id);
  });
});
