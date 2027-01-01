import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  MenuRequirement,
  type IsoDate,
  type MenuRecipe,
  type MinuteRange,
  type RecipeDiet,
} from "@etisk-mat/domain";
import { meritsOf, planMenu, type PlanRecipe, type PlanRequest } from "./plan";
import { TEST_WEIGHTS } from "./testProblems";

/** Kunnskaps testmenyer, med fiktive retter (docs/scoring/fasit/menymotor). */
const { tests } = JSON.parse(
  readFileSync(
    new URL("../../../docs/scoring/fasit/menymotor/testmenyer.json", import.meta.url),
    "utf8",
  ),
) as { tests: { id: string }[] };
const fasit = <T>(id: string) => tests.find((test) => test.id === id) as unknown as T;

interface TestRecipe {
  id: string;
  diet?: RecipeDiet | null;
  activeMinutes?: MinuteRange | null;
  totalMinutes?: MinuteRange | null;
  ingredientIds?: string[];
}
const recipe = (
  { id, diet = null, activeMinutes, totalMinutes, ingredientIds = [] }: TestRecipe,
  rest: Partial<MenuRecipe> = {},
): PlanRecipe => ({
  recipe: {
    id,
    title: id,
    ingredients: ingredientIds.map((name) => ({ id: name, name, category: "annet" })),
    allergens: { certain: [], varying: [], unknown: [] },
    diet,
    ingredientsKnown: true,
    dietCondition: null,
    ...(activeMinutes || totalMinutes
      ? {
          time: {
            activeMinutes: activeMinutes ?? totalMinutes!,
            totalMinutes: totalMinutes ?? activeMinutes!,
            advanceMinutes: 0,
            basis: "test",
          },
        }
      : {}),
    scores: {},
    servings: 1,
    price: { low: 10, high: 10, complete: true },
    ...rest,
  },
});

const krav = (requirement: object): MenuRequirement =>
  MenuRequirement.parse({ level: "krav", ...requirement });
const onske = (requirement: object): MenuRequirement =>
  MenuRequirement.parse({ level: "onske", ...requirement });

/** Fra mandag 4. januar 2027. */
const dayNumber = (index: number) => `2027-01-${String(4 + index).padStart(2, "0")}` as IsoDate;
const request = (
  days: number,
  recipes: readonly PlanRecipe[],
  requirements: readonly MenuRequirement[],
  rest: Partial<PlanRequest> = {},
): PlanRequest => ({
  days: Array.from({ length: days }, (_, index) => ({ date: dayNumber(index), servings: 1 })),
  recipes,
  requirements,
  ingredientName: (id) => id,
  weights: { ...TEST_WEIGHTS, wish: 1 },
  ...rest,
});
const planned = (input: PlanRequest) => {
  const result = planMenu(input);
  if (result.status !== "forslag") throw new Error(JSON.stringify(result));
  return result;
};
const idsOf = (input: PlanRequest) => planned(input).entries.map(({ recipeId }) => recipeId);

describe("harde krav samtidig (Kunnskaps prøve 2)", () => {
  const test = fasit<{
    recipes: TestRecipe[];
    input: {
      dinners: number;
      maxActiveMinutes: number;
      avoidIngredientIds: string[];
      minVegetarian: number;
    };
    expected: { candidates: string[]; allowedMenus: string[][] };
  }>("2-harde-krav");
  const requirements = [
    krav({ kind: "active_time", maxMinutes: test.input.maxActiveMinutes }),
    krav({ kind: "avoid_ingredients", ingredientIds: test.input.avoidIngredientIds }),
    krav({ kind: "diet", diet: "vegetarisk", min: test.input.minVegetarian }),
    krav({ kind: "no_repeats" }),
  ];

  it("gir en av de lovlige menyene, og kontrollen er enig", () => {
    const result = planned(
      request(
        test.input.dinners,
        test.recipes.map((item) => recipe(item)),
        requirements,
      ),
    );
    expect(result.check.status).toBe("oppfylt");
    expect(test.expected.allowedMenus).toContainEqual(
      result.entries.map(({ recipeId }) => recipeId).sort(),
    );
  });

  it("slipper bare de kvalifiserte rettene til", () => {
    const allowed = test.recipes
      .filter(
        (item) =>
          planMenu(request(1, [recipe(item)], requirements.slice(0, 2))).status === "forslag",
      )
      .map(({ id }) => id);
    expect(allowed).toEqual(test.expected.candidates);
  });
});

describe("ingen løsning (Kunnskaps prøve 4)", () => {
  const test = fasit<{
    recipes: TestRecipe[];
    input: { dinners: number; maxTotalMinutes: number };
  }>("4-ingen-losning");
  const requirements = [
    krav({ kind: "diet", diet: "vegansk" }),
    krav({ kind: "total_time", maxMinutes: test.input.maxTotalMinutes }),
    krav({ kind: "no_repeats" }),
  ];
  const recipes = test.recipes.map((item) => recipe(item));

  it("er umulig, og bare 30 minutter hjelper", () => {
    expect(planMenu(request(test.input.dinners, recipes, requirements))).toEqual({
      status: "umulig",
      qualified: 0,
      relaxations: [{ requirement: 1, becomes: { ...requirements[1], maxMinutes: 30 } }],
    });
  });

  it("er usikkert, og ikke umulig, når tre retter til mangler tid", () => {
    const unknown = ["x", "y", "z"].map((id) => recipe({ id, diet: "vegansk" }));
    expect(
      planMenu(request(test.input.dinners, [...recipes, ...unknown], requirements)),
    ).toMatchObject({ status: "usikkert", qualified: 0, mayQualify: ["x", "y", "z"] });
  });
});

describe("tid (Kunnskaps prøve 5)", () => {
  const test = fasit<{
    recipes: TestRecipe[];
    expected: Record<"maxActive30" | "maxTotal45", Record<string, string>>;
  }>("5-tid");
  // Er bare samlet tid kjent, står den som oppskriftens egen tid.
  const recipes = test.recipes.map((item) =>
    item.activeMinutes || !item.totalMinutes
      ? recipe(item)
      : recipe({ id: item.id }, { totalTimeMinutes: item.totalMinutes.high }),
  );
  it.each([
    ["maxActive30", krav({ kind: "active_time", maxMinutes: 30 })],
    ["maxTotal45", krav({ kind: "total_time", maxMinutes: 45 })],
  ] as const)("%s slipper bare gjennom det som sikkert er innenfor", (name, requirement) => {
    for (const item of recipes)
      expect([
        item.recipe.id,
        planMenu(request(1, [item], [requirement])).status === "forslag",
      ]).toEqual([item.recipe.id, test.expected[name][item.recipe.id] === "met"]);
  });
});

describe("det som er bestemt fra før", () => {
  const recipes = ["a", "b", "c", "d", "e"].map((id) =>
    recipe({ id, ingredientIds: [`vare-${id}`] }),
  );

  it("endres ikke når én dag foreslås på nytt", () => {
    const fixed = ["a", "b", undefined, "d"].map((recipeId, index) => ({
      date: dayNumber(index),
      servings: 1,
      ...(recipeId ? { fixed: { recipeId } } : {}),
    }));
    const friday = { date: dayNumber(4), servings: 1, fixed: { title: "Pizza" } };
    const input = request(5, recipes, [krav({ kind: "no_repeats" })], { days: [...fixed, friday] });
    const { entries } = planned(input);
    expect(entries.map(({ recipeId, title }) => recipeId ?? title)).toMatchObject([
      "a",
      "b",
      expect.stringMatching(/^[ce]$/),
      "d",
      "Pizza",
    ]);
  });

  it("kan være en rett som ellers ikke foreslås", () => {
    const side = { ...recipe({ id: "tilbehør" }), onlyFixed: true } as const;
    const days = [
      { date: dayNumber(0), servings: 1, fixed: { recipeId: "tilbehør" } },
      { date: dayNumber(1), servings: 1 },
    ];
    expect(idsOf(request(2, [recipe({ id: "å" }), side], [], { days }))).toEqual(["tilbehør", "å"]);
    expect(planMenu(request(1, [side], [])).status).toBe("umulig");
  });

  it("hindrer ikke resten, selv om det bryter et krav", () => {
    const input = request(
      2,
      recipes,
      [krav({ kind: "avoid_ingredients", ingredientIds: ["vare-a"] })],
      {
        days: [
          { date: dayNumber(0), servings: 1, fixed: { recipeId: "a" } },
          { date: dayNumber(1), servings: 1 },
        ],
      },
    );
    const { entries, check } = planned(input);
    expect(entries[1]!.recipeId).not.toBe("a");
    expect(check.status).toBe("brutt");
  });
});

describe("andre krav og ønsker", () => {
  const fish = recipe({ id: "fisk", ingredientIds: ["torsk"] });
  const stew = recipe({ id: "gryte", ingredientIds: ["linser"] });
  const soup = recipe({ id: "suppe", ingredientIds: ["spinat"] });

  it("gjelder bare dagene kravet nevner", () => {
    const noFishMonday = krav({
      kind: "avoid_ingredients",
      ingredientIds: ["torsk"],
      weekdays: ["mandag"],
    });
    const useSpinach = krav({
      kind: "use_ingredients",
      ingredientIds: ["spinat"],
      by: dayNumber(0),
    });
    expect(idsOf(request(2, [fish, soup], [noFishMonday, krav({ kind: "no_repeats" })]))).toEqual([
      "suppe",
      "fisk",
    ]);
    expect(idsOf(request(2, [fish, stew, soup], [useSpinach]))[0]).toBe("suppe");
  });

  it("oppfyller et ønske når det går, og lar det ligge når et krav stenger", () => {
    const wantsFish = onske({ kind: "use_ingredients", ingredientIds: ["torsk"] });
    expect(idsOf(request(1, [fish, stew], [wantsFish]))).toEqual(["fisk"]);
    const noFish = krav({ kind: "avoid_ingredients", ingredientIds: ["torsk"] });
    expect(idsOf(request(1, [fish, stew], [wantsFish, noFish]))).toEqual(["gryte"]);
  });

  it("holder beløpet, og regner ikke en rett uten pris som gratis", () => {
    const cheap = recipe({ id: "billig" }, { price: { low: 20, high: 25, complete: true } });
    const unknown = recipe({ id: "ukjent" }, { price: { low: 5, high: 5, complete: false } });
    const within = (nok: number) =>
      planMenu(request(1, [cheap, unknown], [krav({ kind: "max_price", nok })]));
    expect(within(25)).toMatchObject({ status: "forslag", entries: [{ recipeId: "billig" }] });
    expect(within(10)).toMatchObject({ status: "usikkert", mayQualify: ["ukjent"] });
  });

  it("foreslår aldri å gi slipp på en allergi", () => {
    const nuts = recipe(
      { id: "nøtter" },
      { allergens: { certain: ["nøtter"], varying: [], unknown: [] } as MenuRecipe["allergens"] },
    );
    const result = planMenu(
      request(1, [nuts], [krav({ kind: "avoid_allergens", allergens: ["nøtter"] })]),
    );
    expect(result).toEqual({ status: "umulig", qualified: 0, relaxations: [] });
  });

  it("gir samme svar uansett hvilken rekkefølge rettene kommer i", () => {
    const some = [fish, stew, soup];
    expect(idsOf(request(2, some, []))).toEqual(idsOf(request(2, [...some].reverse(), [])));
  });
});

describe("hvor god en rett er på hvert hensyn", () => {
  const scored = (health: number, nok: number) =>
    meritsOf({
      scores: {
        health: { value: health, preliminary: false },
        welfare: { value: 90, preliminary: true },
      },
      price: { low: nok, high: nok, complete: true },
    });

  it("skiller ikke på forskjeller som er mindre enn usikkerheten, og lar det foreløpige være ukjent", () => {
    expect(scored(71, 41)).toEqual(scored(72, 39));
    expect(scored(71, 41)).toEqual({ health: 0.7, price: 0.6 });
  });

  it("lar en ufullstendig pris telle som dyr, men aldri som billig", () => {
    const partly = (nok: number) =>
      meritsOf({ scores: {}, price: { low: nok, high: nok, complete: false } }).price;
    expect(partly(10)).toBe(0.5);
    expect(partly(90)).toBeCloseTo(0.1);
  });
});
