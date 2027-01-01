import { describe, expect, it } from "vitest";
import {
  EMPTY_INGREDIENT_PREFERENCES,
  addDays,
  datesFrom,
  type PlannedDish,
} from "@etisk-mat/domain";
import { committedIngredients, committedSiteViews } from "@/lib/committed-basis";
import { proposeMenu, type MenuProposal, type ProposalInput } from "./propose";
import { dinnerValue } from "./weights";
import { NO_WISHES } from "./wishes";

const MONDAY = "2027-01-04";
const recipes = committedSiteViews();
const byId = new Map(recipes.map((view) => [view.id, view]));
const idOf = (slug: string) => recipes.find((view) => view.slug === slug)!.id;

const propose = (rest: Partial<ProposalInput> = {}) =>
  proposeMenu({
    dates: datesFrom(MONDAY, 7),
    wishes: NO_WISHES,
    recipes,
    preferences: EMPTY_INGREDIENT_PREFERENCES,
    targetKcal: null,
    without: new Set(),
    keep: [],
    planned: [],
    ingredientName: (id) => committedIngredients.get(id)?.canonicalName,
    ...rest,
  });
function dinnersOf(proposal: MenuProposal) {
  if (proposal.status !== "forslag") throw new Error(JSON.stringify(proposal));
  return proposal.dinners;
}
const planned = (date: string, recipeId: string, rest: Partial<PlannedDish> = {}): PlannedDish => ({
  id: crypto.randomUUID(),
  date,
  meal: "middag",
  recipeId,
  locked: false,
  cooked: null,
  portions: { servings: null, eating: null, leftovers: [] },
  leftoversOf: null,
  ...rest,
});

describe("forslag til en uke", () => {
  const week = dinnersOf(propose());

  it("har sju ulike hovedretter til middag, og samme svar hver gang", () => {
    expect(week.map(({ date }) => date)).toEqual(datesFrom(MONDAY, 7));
    expect(new Set(week.map(({ recipeId }) => recipeId)).size).toBe(7);
    for (const { recipeId } of week) {
      const { categories } = byId.get(recipeId)!;
      expect(categories?.meals).toContain("middag");
      expect(categories?.servingRoles).toContain("hovedrett");
    }
    expect(propose({ recipes: [...recipes].reverse() })).toEqual(propose());
  });

  it("endrer bare onsdagen når den byttes", () => {
    const wednesday = week[2]!;
    const again = dinnersOf(
      propose({
        keep: week.filter((dinner) => dinner !== wednesday),
        without: new Set([wednesday.recipeId]),
      }),
    );
    expect(again[2]!.recipeId).not.toBe(wednesday.recipeId);
    expect(again.filter((_, index) => index !== 2)).toEqual(
      week.filter((dinner) => dinner !== wednesday),
    );
  });

  it("gjentar ikke det som alt ligger i uka, og rører det ikke", () => {
    const [friday] = [addDays(MONDAY, 4)];
    const dinners = dinnersOf(
      propose({
        dates: datesFrom(MONDAY, 4),
        planned: [planned(friday, week[0]!.recipeId), planned(MONDAY, week[1]!.recipeId)],
      }),
    );
    expect(dinners.map(({ date }) => date)).toEqual(datesFrom(MONDAY, 4));
    expect(dinners.map(({ recipeId }) => recipeId)).not.toContain(week[1]!.recipeId);
  });
});

describe("det brukeren unngår og ønsker", () => {
  it("foreslår aldri noe som har eller kan ha et allergen brukeren unngår", () => {
    const proposal = propose({
      dates: datesFrom(MONDAY, 3),
      preferences: { ...EMPTY_INGREDIENT_PREFERENCES, excludedAllergens: ["gluten"] },
    });
    for (const { recipeId } of dinnersOf(proposal)) {
      const { certain, unknown } = byId.get(recipeId)!.allergens;
      expect(certain).not.toContain("gluten");
      expect(unknown).toEqual([]);
    }
  });

  it("gir retter med korianderfrø til den som unngår fersk koriander", () => {
    const fresh = [...committedIngredients.values()].find(
      ({ canonicalName }) => canonicalName === "Koriander",
    )!;
    const withSeeds = recipes.filter((view) =>
      view.allIngredients.some(({ name }) => /korianderfrø|malt koriander/i.test(name)),
    );
    expect(withSeeds.length).toBeGreaterThan(0);
    const [dish] = withSeeds.filter(
      (view) =>
        !view.allIngredients.some(({ id }) => id === fresh.id) &&
        view.categories?.servingRoles.includes("hovedrett"),
    );
    const proposal = propose({
      dates: [MONDAY],
      recipes: [dish!],
      preferences: { ...EMPTY_INGREDIENT_PREFERENCES, excludedIngredientIds: [fresh.id] },
    });
    expect(dinnersOf(proposal)[0]!.recipeId).toBe(dish!.id);
  });

  it("foreslår ikke det brukeren har sagt nei til", () => {
    const only = [byId.get(idOf("falafel"))!];
    const proposal = propose({ dates: [MONDAY], recipes: only, without: new Set([only[0]!.id]) });
    expect(proposal).toEqual({ status: "ingen", uncertain: [], eased: [] });
  });

  it("foreslår lettelser som faktisk virker", () => {
    const wishes = { ...NO_WISHES, maxMinutes: 5 };
    const timed = recipes.map((view) => ({ ...view, totalTimeMinutes: 40 }));
    const proposal = propose({ wishes, recipes: timed });
    if (proposal.status !== "ingen") throw new Error("Skulle ikke gått");
    expect(proposal.eased).toEqual([
      { label: "Øk tiden til 45 minutter", wishes: { ...wishes, maxMinutes: 45 } },
    ]);
    expect(propose({ wishes: proposal.eased[0]!.wishes, recipes: timed }).status).toBe("forslag");
  });
});

describe("fast kosthold og ukjent tid", () => {
  it("holder kostholdet i alle middagene, og foreslår aldri å gi slipp på det", () => {
    for (const diet of ["vegetarisk", "vegansk"] as const) {
      const wishes = { ...NO_WISHES, diet };
      const fits = diet === "vegansk" ? ["vegansk"] : ["vegansk", "vegetarisk"];
      for (const { recipeId } of dinnersOf(propose({ wishes, dates: datesFrom(MONDAY, 3) })))
        expect(fits).toContain(byId.get(recipeId)!.diet);
      const meat = recipes.filter((view) => !fits.includes(view.diet ?? ""));
      expect(propose({ wishes, recipes: meat })).toMatchObject({ status: "ingen", eased: [] });
    }
  });

  it("tilbyr å fjerne tidsgrensen når tiden er ukjent for de fleste rettene", () => {
    const wishes = { ...NO_WISHES, maxMinutes: 30 };
    const untimed = recipes.map((view) => ({
      ...view,
      totalTimeMinutes: undefined,
      menuFacts: undefined,
    }));
    expect(propose({ wishes, recipes: untimed })).toMatchObject({
      status: "ingen",
      eased: [{ label: "Fjern tidsgrensen", wishes: NO_WISHES }],
    });
  });
});

describe("hvor god en middag er", () => {
  it("er «Mest for pengene» avrundet til nærmeste 5, også når salt mangler pris", () => {
    const view = byId.get(idOf("rod-linsesuppe"))!;
    expect(view.priceComplete).toBe(false);
    const ethics = view.scores.find(({ dimension }) => dimension === "ethics")!.value!;
    const price = 100 / (1 + (view.comparablePriceNok! / 40) ** 2);
    const byHand = ethics ** 0.8 * price ** 0.2;
    expect(Math.abs(dinnerValue(view, "balansert", 1)! * 100 - byHand)).toBeLessThanOrEqual(2.5);
  });

  it("er ukjent når prisen er det", () => {
    const view = { ...byId.get(idOf("falafel"))!, comparablePriceNok: undefined };
    expect(dinnerValue(view, "balansert", 1)).toBeUndefined();
  });
});
