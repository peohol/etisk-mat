import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  MenuRequirement,
  checkMenu,
  type IsoDate,
  type MenuRecipe,
  type MinuteRange,
  type RecipeDiet,
} from "@etisk-mat/domain";
import { planMenu, traitsOf, type PlanRecipe, type PlanRequest } from "./plan";
import { TEST_WEIGHTS, numbers } from "./testProblems";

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
    ingredients: ingredientIds.map((name) => ({
      id: name,
      name,
      category: name === "torsk" ? "fisk_skalldyr" : "annet",
    })),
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
    expect(planMenu(request(test.input.dinners, recipes, requirements))).toMatchObject({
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

describe("det som er bestemt, og som alt bryter et krav", () => {
  const recipes = ["a", "b"].map((id) => recipe({ id }, { diet: id === "a" ? "vegansk" : null }));
  const days = (...meals: (string | undefined)[]) =>
    meals.map((meal, index) => ({
      date: dayNumber(index),
      servings: 1,
      ...(meal
        ? {
            fixed: recipes.some((r) => r.recipe.id === meal) ? { recipeId: meal } : { title: meal },
          }
        : {}),
    }));

  it.each(["a", "Pizza"])("%s to ganger hindrer ikke resten, men gjentas ikke igjen", (meal) => {
    const input = request(3, recipes, [krav({ kind: "no_repeats" })], {
      days: days(meal, meal, undefined),
    });
    const { entries, check } = planned(input);
    expect(check.status).toBe("brutt");
    if (meal === "a") expect(entries[2]!.recipeId).toBe("b");
  });

  it("teller med i «høyst», som da ikke gir rom for flere", () => {
    const vegetable = { meals: ["middag"], servingRoles: [], dishTypes: ["suppe"] } as never;
    const other = { meals: ["middag"], servingRoles: [], dishTypes: [] } as never;
    const some = [
      recipe({ id: "a" }, { categories: vegetable }),
      recipe({ id: "b" }, { categories: vegetable }),
      recipe({ id: "c" }, { categories: other }),
    ];
    const input = request(3, some, [krav({ kind: "category", category: "suppe", max: 1 })], {
      days: days("a", "a", undefined).map((day) => day),
    });
    expect(planned(input).entries[2]!.recipeId).toBe("c");
  });

  it("bruker av beløpet", () => {
    const priced = [10, 30].map((nok) =>
      recipe({ id: `r${nok}` }, { price: { low: nok, high: nok, complete: true } }),
    );
    const input = (nok: number) =>
      planMenu(
        request(2, priced, [krav({ kind: "max_price", nok })], {
          days: [
            { date: dayNumber(0), servings: 1, fixed: { recipeId: "r30" } },
            { date: dayNumber(1), servings: 1 },
          ],
        }),
      );
    expect(input(40)).toMatchObject({ status: "forslag", entries: [{}, { recipeId: "r10" }] });
    // 30 kr er brukt, og resten rekker ikke. Under 30 kr er det den bestemte retten alene som sprenger beløpet.
    expect(input(39)).toMatchObject({ status: "umulig", spent: [] });
    expect(input(29)).toMatchObject({ status: "umulig", spent: [0] });
  });
});

/** Oversettelsen fra krav til søk, prøvd mot alle mulige menyer vurdert av `checkMenu` alene. */
describe("alle krav på små, tilfeldige oppgaver", () => {
  const allMenus = (ids: readonly string[], days: number): string[][] =>
    days === 0 ? [[]] : allMenus(ids, days - 1).flatMap((menu) => ids.map((id) => [...menu, id]));

  function randomRequest(seed: number): PlanRequest {
    const { below } = numbers(seed * 7919 + 17);
    const pick = <T>(...options: T[]): T => options[below(options.length)]!;
    const maybe = <T extends object>(value: T) => pick<T | object>(value, {});
    const recipes = Array.from({ length: 2 + below(4) }, (_, index) => {
      const low = 10 + 5 * below(4);
      const minutes = 10 + 5 * below(6);
      return recipe(
        {
          id: `rett-${index}`,
          diet: pick<RecipeDiet | null>("vegansk", "vegetarisk", null),
          totalMinutes: pick<MinuteRange | null>(null, { low: minutes, high: minutes + 10 }),
          ingredientIds: pick<string[]>(["torsk"], ["spinat"], ["torsk", "spinat"], []),
        },
        {
          ingredientsKnown: below(4) > 0,
          mainIngredientIds: pick<string[] | undefined>(["torsk"], ["spinat"], undefined),
          categories: pick<unknown>(
            undefined,
            { meals: ["middag"], servingRoles: ["hovedrett"], dishTypes: ["suppe"] },
            { meals: ["middag"], servingRoles: ["hovedrett"], dishTypes: [] },
          ) as MenuRecipe["categories"],
          allergens: {
            certain: pick<string[]>(["melk"], [], []),
            varying: [],
            unknown: pick<string[]>(["saus"], [], []),
          } as unknown as MenuRecipe["allergens"],
          scores: pick<MenuRecipe["scores"]>(
            {},
            { health: { value: 40 + 10 * below(6), preliminary: below(3) === 0 } },
          ),
          price: pick<MenuRecipe["price"]>(
            null,
            { low, high: low + 10, complete: true },
            { low, high: low + 10, complete: true },
            { low, high: low, complete: false },
          ),
        },
      );
    });
    const requirements = Array.from({ length: 1 + below(3) }, () =>
      krav({
        ...pick<object>(
          { kind: "avoid_allergens", allergens: ["melk"] },
          { kind: "avoid_ingredients", ingredientIds: ["torsk"] },
          { kind: "diet", diet: pick("vegansk", "vegetarisk"), ...maybe({ min: 1 + below(2) }) },
          {
            kind: "category",
            category: "suppe",
            ...maybe({ max: 1 + below(2) }),
            ...maybe({ min: 1 }),
          },
          {
            kind: "main_ingredient",
            ingredientCategory: "fisk_skalldyr",
            ...maybe({ min: 1 + below(2) }),
          },
          { kind: "total_time", maxMinutes: 20 + 10 * below(3) },
          { kind: "min_score", dimension: "health", value: 60 },
          { kind: "max_price", nok: 15 + 10 * below(6) },
          { kind: "use_ingredients", ingredientIds: ["spinat"], ...maybe({ by: dayNumber(1) }) },
          { kind: "no_repeats" },
        ),
        // Den første dagen er en mandag, så kravet gjelder alltid minst ett måltid.
        ...maybe({ weekdays: pick(["mandag"], ["mandag", "onsdag"]) }),
      }),
    );
    return request(1 + below(3), recipes, requirements);
  }

  it("sier forslag, usikkert og umulig når det er riktig", () => {
    const seen = { forslag: 0, usikkert: 0, umulig: 0 };
    for (let seed = 1; seed <= 1500; seed++) {
      const input = randomRequest(seed);
      const byId = new Map(input.recipes.map(({ recipe: item }) => [item.id, item]));
      const statuses = new Set(
        allMenus([...byId.keys()], input.days.length).map(
          (menu) =>
            checkMenu(
              menu.map((recipeId, index) => ({ ...input.days[index]!, recipeId })),
              input.requirements,
              ({ recipeId }) => byId.get(recipeId!),
              (id) => id,
            ).status,
        ),
      );
      const right = statuses.has("oppfylt")
        ? "forslag"
        : statuses.has("uavklart")
          ? "usikkert"
          : "umulig";
      const result = planMenu(input);
      expect([seed, result.status]).toEqual([seed, right]);
      if (result.status === "forslag") expect(result.check.status).toBe("oppfylt");
      if (result.status === "usikkert") expect(result.unclear.length).toBeGreaterThan(0);
      seen[right]++;
    }
    // Prøven sier bare noe når alle tre svarene er med.
    for (const count of Object.values(seen)) expect(count).toBeGreaterThan(100);
  });

  it("gir samme svar når en dag er bestemt, og den dagen ikke selv bryter noe", () => {
    const seen = { forslag: 0, usikkert: 0, umulig: 0 };
    for (let seed = 1; seed <= 1500; seed++) {
      const input = randomRequest(seed);
      const byId = new Map(input.recipes.map(({ recipe: item }) => [item.id, item]));
      const [first, ...rest] = input.days;
      const recipeId = input.recipes[0]!.recipe.id;
      const statusOf = (menu: readonly string[], requirements = input.requirements) =>
        checkMenu(
          menu.map((id, index) => ({ ...input.days[index]!, recipeId: id })),
          requirements,
          ({ recipeId }) => byId.get(recipeId!),
          (id) => id,
        ).status;
      // Krav som gjelder hvert måltid for seg. Resten handler om antall, beløp og gjentakelse, og deles av dagene.
      const perMeal = input.requirements.filter(
        (item) =>
          !["max_price", "use_ingredients", "no_repeats"].includes(item.kind) &&
          !("min" in item) &&
          !("max" in item),
      );
      // Uten full pris på den bestemte retten kan ingen si sikkert om beløpet holder.
      const priceKnown =
        input.recipes[0]!.recipe.price?.complete === true ||
        input.requirements.every(({ kind }) => kind !== "max_price");
      if (statusOf([recipeId], perMeal) !== "oppfylt" || !priceKnown) continue;
      const statuses = new Set(
        allMenus([...byId.keys()], rest.length).map((menu) => statusOf([recipeId, ...menu])),
      );
      const right = statuses.has("oppfylt")
        ? "forslag"
        : statuses.has("uavklart")
          ? "usikkert"
          : "umulig";
      const result = planMenu({ ...input, days: [{ ...first!, fixed: { recipeId } }, ...rest] });
      expect([seed, result.status]).toEqual([seed, right]);
      if (result.status === "forslag") expect(result.entries[0]!.recipeId).toBe(recipeId);
      seen[right]++;
    }
    for (const count of Object.values(seen)) expect(count).toBeGreaterThan(50);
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

  it("sier at det er prisen som er usikker, når beløpet ligger inne i anslaget", () => {
    const some = ["a", "b"].map((id) =>
      recipe({ id }, { price: { low: 10, high: 20, complete: true } }),
    );
    const result = planMenu(request(3, some, [krav({ kind: "max_price", nok: 50 })]));
    expect(result).toMatchObject({ status: "usikkert", mayQualify: [], unclear: [0] });
  });

  it("foreslår en meny selv om et krav er fritekst, og sier at det ikke er kontrollert", () => {
    const { check } = planned(request(1, [fish], [krav({ kind: "other", text: "Noe koselig" })]));
    expect(check).toMatchObject({ status: "uavklart", results: [{ status: "uavklart" }] });
  });

  it("gjelder «ingen gjentakelse på mandager» bare mandager", () => {
    const input = request(2, [fish], [krav({ kind: "no_repeats", weekdays: ["mandag"] })]);
    expect(idsOf(input)).toEqual(["fisk", "fisk"]);
  });

  it("foreslår ikke å slippe en vare man unngår", () => {
    const noFish = krav({ kind: "avoid_ingredients", ingredientIds: ["torsk"] });
    expect(planMenu(request(1, [fish], [noFish]))).toMatchObject({ relaxations: [] });
  });

  it("foreslår aldri å gi slipp på en allergi", () => {
    const nuts = recipe(
      { id: "nøtter" },
      { allergens: { certain: ["nøtter"], varying: [], unknown: [] } as MenuRecipe["allergens"] },
    );
    const result = planMenu(
      request(1, [nuts], [krav({ kind: "avoid_allergens", allergens: ["nøtter"] })]),
    );
    expect(result).toMatchObject({ status: "umulig", qualified: 0, relaxations: [] });
  });

  it("gir samme svar uansett hvilken rekkefølge rettene kommer i", () => {
    const some = [fish, stew, soup];
    expect(idsOf(request(2, some, []))).toEqual(idsOf(request(2, [...some].reverse(), [])));
  });
});

describe("likhet mellom retter", () => {
  const main = (...ids: string[]) =>
    traitsOf(undefined, { mainIngredientIds: ids, cuisine: null }).mainIngredient;

  it("regner tørre og hermetiske kikerter som samme råvare, men ikke kikerter og bønner", () => {
    expect(main("ing-hermetiske-kikerter")).toEqual(main("ing-mvt-kikerter"));
    expect(main("ing-kyllingfilet")).toEqual(main("ing-kylling"));
    expect(main("ing-mvt-svarte-bonner")).not.toEqual(main("ing-mvt-kikerter"));
  });
});
