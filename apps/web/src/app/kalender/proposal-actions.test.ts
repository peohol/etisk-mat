import { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addDays,
  defaultUserPreferences,
  type PlannedDish,
  type UserPreferences,
} from "@etisk-mat/domain";
import { todayInNorway } from "@/lib/meal-calendar/dates";
import { NO_WISHES } from "@/lib/menu-proposal/wishes";

const calendar = vi.hoisted(() => ({
  between: vi.fn(),
  settings: vi.fn(),
  addAll: vi.fn(),
  remove: vi.fn(),
}));
const site = vi.hoisted(() => ({ enabled: true, preferences: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/meal-calendar/server", async () => {
  const { committedRecipeView, committedSiteRecipes } = await import("@/lib/committed-basis");
  const { exclusionsOf } = await import("@/lib/exclusions");
  const { plannedSides } = await import("@/lib/meal-calendar/sides");
  const recipeById = new Map(committedSiteRecipes().map((recipe) => [recipe.id, recipe]));
  return {
    mealCalendar: async () => calendar,
    loadPlannedSides: async ({ ingredients }: UserPreferences) =>
      plannedSides({ recipeById, viewOf: committedRecipeView }, exclusionsOf(ingredients)),
  };
});
vi.mock("@/lib/supabase/feature-switch", () => ({ isFeatureEnabled: async () => site.enabled }));
vi.mock("@/app/konto/preferences-actions", () => ({ loadPreferences: site.preferences }));
vi.mock("@/data/published-ingredients", async () => {
  const { committedIngredients } = await import("@/lib/committed-basis");
  return { loadPublishedIngredients: async () => [...committedIngredients.values()] };
});
vi.mock("@/lib/recipe-visibility", async () => {
  const { committedSiteViews } = await import("@/lib/committed-basis");
  return { loadVisibleRecipeViews: async () => committedSiteViews() };
});

const { addProposal, proposeDinners, undoProposal } = await import("./proposal-actions");

const TODAY = todayInNorway();
const TOMORROW = addDays(TODAY, 1);
const ask = { dates: [TODAY, TOMORROW], wishes: NO_WISHES };
const dish = (date: string, recipeId: string): PlannedDish => ({
  id: "00000000-0000-4000-8000-0000000000d1",
  date,
  meal: "middag",
  recipeId,
  locked: false,
  cooked: null,
  portions: { servings: null, eating: null, leftovers: [] },
  sides: null,
  leftoversOf: null,
});

beforeEach(() => {
  vi.resetAllMocks();
  site.enabled = true;
  site.preferences.mockResolvedValue(defaultUserPreferences("anne", new Date(0).toISOString()));
  calendar.between.mockResolvedValue([]);
  calendar.settings.mockResolvedValue({ tracksCooking: false, blockedRecipeIds: [] });
});

async function proposed(input: Parameters<typeof proposeDinners>[0] = ask) {
  const { proposal } = await proposeDinners(input);
  if (proposal?.status !== "forslag") throw new Error("Fikk ikke noe forslag");
  return proposal.dinners.map(({ date, recipeId }) => ({ date, recipeId }));
}

describe("å be om et forslag", () => {
  it("lagrer ingenting", async () => {
    expect(await proposed()).toHaveLength(2);
    expect(calendar.addAll).not.toHaveBeenCalled();
  });

  it("gjør ingenting når forslagene er slått av", async () => {
    site.enabled = false;
    expect(await proposeDinners(ask)).toEqual({ error: expect.any(String) });
    expect(await addProposal([{ date: TODAY, recipeId: "x" }])).toEqual({
      error: expect.any(String),
    });
    expect(calendar.between).not.toHaveBeenCalled();
  });

  it("foreslår ingenting når vi ikke vet hva brukeren unngår", async () => {
    site.preferences.mockResolvedValue(null);
    expect(await proposeDinners(ask)).toEqual({ error: expect.any(String) });
    site.preferences.mockRejectedValue(new Error("nede"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await proposeDinners(ask)).toEqual({ error: expect.any(String) });
  });

  it("utelater retter brukeren har bedt om å slippe", async () => {
    const [first] = await proposed();
    calendar.settings.mockResolvedValue({ blockedRecipeIds: [first!.recipeId] });
    expect((await proposed()).map(({ recipeId }) => recipeId)).not.toContain(first!.recipeId);
  });

  it("sier fra når en beholdt rett er borte, i stedet for å gi en dag mindre", async () => {
    const keep = [{ date: TODAY, recipeId: "skjult-rett" }];
    expect(await proposeDinners({ ...ask, keep })).toEqual({ error: expect.any(String) });
  });

  it("avviser dager som er passert, og for mange dager", async () => {
    const wrong = { error: expect.any(String) };
    expect(await proposeDinners({ ...ask, dates: [addDays(TODAY, -1)] })).toEqual(wrong);
    const many = Array.from({ length: 8 }, (_, index) => addDays(TODAY, index));
    expect(await proposeDinners({ ...ask, dates: many })).toEqual(wrong);
  });
});

describe("å legge forslaget i kalenderen", () => {
  it("legger inn alt samlet, og gir det som skal til for å angre", async () => {
    const dinners = await proposed();
    const added = dinners.map((dinner, index) => ({
      ...dinner,
      id: `00000000-0000-4000-8000-00000000000${index}`,
    }));
    calendar.addAll.mockResolvedValue({ outcome: "done", added });
    expect(await addProposal(dinners)).toEqual({ added });
    expect(calendar.addAll).toHaveBeenCalledWith(
      dinners.map((dinner) => ({ ...dinner, meal: "middag" })),
    );
    calendar.remove.mockResolvedValue("done");
    expect(await undoProposal(added)).toEqual({});
    calendar.remove.mockResolvedValueOnce("cooked");
    expect(await undoProposal(added)).toEqual({ error: expect.any(String) });
  });

  it("tar forslaget ut igjen når en annen enhet la inn noe akkurat da", async () => {
    const dinners = await proposed();
    const added = dinners.map((dinner, index) => ({
      ...dinner,
      id: `00000000-0000-4000-8000-00000000000${index}`,
    }));
    calendar.addAll.mockResolvedValue({ outcome: "done", added });
    calendar.between
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        ...added.map((mine) => ({ ...dish(mine.date, mine.recipeId), id: mine.id })),
        dish(TOMORROW, "recipe-falafel"),
      ]);
    expect(await addProposal(dinners)).toEqual({ error: expect.any(String) });
    expect(calendar.remove.mock.calls).toEqual(added.map((mine) => [mine]));
  });

  it("avviser et foreldet forslag, og oppdaterer siden så de ledige dagene stemmer", async () => {
    const dinners = await proposed();
    calendar.between.mockResolvedValue([dish(TOMORROW, "recipe-falafel")]);
    expect(await addProposal(dinners)).toEqual({ error: expect.any(String) });
    expect(revalidatePath).toHaveBeenCalledWith("/kalender");
    expect(await proposeDinners(ask)).toEqual({ error: expect.any(String) });
    calendar.between.mockResolvedValue([]);
    expect(await addProposal([{ date: TODAY, recipeId: "skjult-rett" }])).toEqual({
      error: expect.any(String),
    });
    expect(calendar.addAll).not.toHaveBeenCalled();
  });
});
