import { describe, expect, it } from "vitest";
import { foodGroupOf } from "./foodGroup";
import { MealSideId } from "./portionReference";
import type { Recipe } from "./recipe";
import { RecipePortions, type ServedWith } from "./recipePortions";
import {
  additionWeighing,
  allowedChoices,
  chosenAdditions,
  isWholeMeal,
  mealAdditions,
  mealComponentsOf,
  missingComponents,
  sideChoices,
  withAdditions,
} from "./wholeMeal";

const rice = { group: "mettende", grams: 55, kcal: 190, proteinGrams: 4 } as const;
const fish = { group: "protein", grams: 150, kcal: 150, proteinGrams: 28 } as const;
const carrot = { group: "gronnsaker", grams: 100, kcal: 25, proteinGrams: 1 } as const;

it("bare ris og pasta er veid tørre", () => {
  expect(MealSideId.options.filter((side) => additionWeighing({ side }))).toEqual(["ris", "pasta"]);
  expect(additionWeighing({ side: "ris" })).toBe("veid tørr");
});

describe("om retten er et helt måltid", () => {
  const bread = { component: "mettende" } as const;
  const servedWith: ServedWith[] = [
    { side: "brod", inSource: false, purpose: "servering" },
    { side: "gronnsaker", inSource: false, purpose: "ernaering" },
  ];

  it("er det alene når den er vurdert til det, uansett hva som bare anbefales", () => {
    expect(isWholeMeal({ completeFor: ["middag"], servedWith }, "middag", [])).toBe(true);
    expect(isWholeMeal({ completeFor: ["lunsj"] }, "middag", [])).toBe(false);
  });

  it("er det med alt den må serveres med, men trenger ikke det som bare anbefales", () => {
    expect(isWholeMeal({ completeFor: [], servedWith }, "middag", [bread])).toBe(true);
    expect(isWholeMeal({ completeFor: [], servedWith }, "middag", [])).toBe(false);
    expect(
      isWholeMeal({ completeFor: [], servedWith }, "middag", [{ component: "gronnsaker" }]),
    ).toBe(false);
  });

  it("er det ikke når det ikke er vurdert", () => {
    expect(isWholeMeal(undefined, "middag", [bread])).toBe(false);
    expect(isWholeMeal({ servedWith }, "middag", [bread])).toBe(false);
  });
});

describe("gruppen en ingrediens hører til", () => {
  it("følger kategorien, men potet er mettende og tofu er protein", () => {
    expect(foodGroupOf({ id: "ing-mvt-gulrot", category: "grønnsak" })).toBe("gronnsaker");
    expect(foodGroupOf({ id: "ing-mvt-potet", category: "grønnsak" })).toBe("mettende");
    expect(foodGroupOf({ id: "ing-mvt-tofu", category: "annet" })).toBe("protein");
    expect(foodGroupOf({ id: "ing-panko", category: "korn" })).toBe("ingen");
    expect(foodGroupOf({ id: "ing-mvt-kokebanan", category: "frukt" })).toBe("mettende");
    expect(foodGroupOf({ id: "ing-kapers", category: "grønnsak" })).toBe("ingen");
    expect(foodGroupOf({ id: "ing-soyamelk", category: "tørrvarer_bakevarer" })).toBe("ingen");
  });

  it("er ukjent for en ny ingrediens i en kategori som rommer litt av alt", () => {
    expect(foodGroupOf({ id: "ing-ny", category: "annet" })).toBeUndefined();
  });
});

describe("delene av et helt måltid", () => {
  it("har alle tre, eller sier hva som mangler", () => {
    expect(missingComponents(mealComponentsOf([rice, fish, carrot], true))).toEqual([]);
    expect(missingComponents(mealComponentsOf([fish], true))).toEqual(["mettende", "gronnsaker"]);
  });

  it("krever nok av hver del", () => {
    const components = (kcal: number, grams: number) =>
      mealComponentsOf([{ ...rice, kcal }, fish, { ...carrot, grams }], true);
    expect(components(90, 75)).toEqual({ mettende: true, protein: true, gronnsaker: true });
    expect(components(89, 74)).toEqual({ mettende: false, protein: true, gronnsaker: false });
  });

  it("krever både en proteinkilde og nok protein i hele måltidet", () => {
    const proteinOf = (lines: Parameters<typeof mealComponentsOf>[0]) =>
      mealComponentsOf(lines, true).protein;
    // 10 g protein er 40 av 400 kcal, altså 10 %.
    expect(proteinOf([{ group: "protein", kcal: 400, proteinGrams: 10 }])).toBe(true);
    expect(proteinOf([{ group: "protein", kcal: 400, proteinGrams: 9.9 }])).toBe(false);
    expect(proteinOf([{ group: "mettende", kcal: 100, proteinGrams: 20 }])).toBe(false);
  });

  it("er ukjent, og ikke mangler, når det vi ikke vet kan avgjøre", () => {
    expect(mealComponentsOf([fish, { group: "gronnsaker" }], true).gronnsaker).toBeUndefined();
    expect(mealComponentsOf([{ group: undefined, kcal: 120 }], true).mettende).toBeUndefined();
    expect(mealComponentsOf([{ group: undefined, kcal: 20 }], true).mettende).toBe(false);
    expect(mealComponentsOf([rice, fish], false).protein).toBeUndefined();
    // Det kjente er nok alene.
    expect(mealComponentsOf([carrot, { group: "gronnsaker" }], true).gronnsaker).toBe(true);
  });
});

describe("protein når noe mangler", () => {
  const proteinOf = (...lines: Parameters<typeof mealComponentsOf>[0]) =>
    mealComponentsOf(lines, true).protein;
  const potato = { group: "mettende", grams: 400, kcal: 300, proteinGrams: 6 } as const;

  it("er ukjent når det ukjente kan være nok", () => {
    // 6 g av 400 kcal er 6 %. Med opptil 25 g til kan det være langt over 10 %.
    expect(proteinOf(potato, { group: "protein", grams: 100, kcal: 100 })).toBeUndefined();
    // 12 g av 400 kcal er 12 %, men uten energien i osten vet vi ikke andelen.
    const cheese = { group: "protein", grams: 100, proteinGrams: 6 } as const;
    expect(proteinOf({ ...potato, kcal: 400 }, cheese)).toBeUndefined();
  });

  it("avgjøres når det ukjente er for lite til å endre svaret", () => {
    expect(proteinOf(fish, { group: "mettende", grams: 10 })).toBe(true);
    expect(proteinOf(potato, { group: "protein", grams: 1, kcal: 4 })).toBe(false);
  });

  it("påvirkes ikke av krydder uten mengde, men av mat uten mengde", () => {
    expect(proteinOf(fish, { group: "ingen" })).toBe(true);
    expect(proteinOf(fish, { group: "mettende" })).toBeUndefined();
  });
});

describe("tilbehøret som gjør retten til et helt måltid", () => {
  const servedWith = [
    { side: "brod", grams: 40, inSource: false },
    { side: "gulrot", inSource: false },
    { side: "frukt", inSource: true },
  ] as const;

  it("skiller det som trengs fra det som er et forslag, og tar bare med bestemte varer", () => {
    expect(
      mealAdditions({ completeFor: ["lunsj"], servedWith: [...servedWith] }, "middag"),
    ).toMatchObject([
      { side: "brod", ingredientId: "ing-mvt-loff", grams: 40, needed: true },
      { side: "gulrot", ingredientId: "ing-mvt-gulrot", grams: 100, needed: false },
    ]);
  });

  it("legger bare til forslaget når retten alt er et helt måltid, og er ukjent når det ikke er vurdert", () => {
    const sides = (completeFor?: "lunsj"[]) =>
      mealAdditions({ completeFor, servedWith: [...servedWith] }, "lunsj")?.map(({ side }) => side);
    expect(sides(["lunsj"])).toEqual(["gulrot"]);
    expect(sides(undefined)).toBeUndefined();
  });

  it("blir egne linjer for alle porsjonene, i vekten ingrediensen har før koking", () => {
    const recipe = {
      servings: 4,
      ingredients: [],
      portions: { source: {}, completeFor: [], servedWith: [{ side: "ris", inSource: false }] },
    } as unknown as Recipe;
    const meal = withAdditions(recipe, mealAdditions(recipe.portions, "middag")!);
    // 55 g tørr ris til hver av fire.
    expect(meal.ingredients).toMatchObject([
      { ingredientId: "ing-kokt-ris", displayQuantity: 220, canonicalUnit: "g" },
    ]);
    expect(meal.portions).not.toHaveProperty("servedWith");
    expect(recipe.ingredients).toEqual([]);
  });

  it("følger det som er sagt om hvorfor det er med, og tar ikke med alternativene", () => {
    expect(
      mealAdditions(
        {
          completeFor: [],
          servedWith: [
            { side: "poteter", inSource: true, purpose: "servering" },
            { side: "ris", inSource: false, purpose: "servering", alternative: true },
            { side: "kal", inSource: false, purpose: "servering" },
          ],
        },
        "middag",
      ),
    ).toMatchObject([
      { side: "poteter", needed: true },
      { side: "kal", needed: true },
    ]);
  });

  it("tar med seg alternativene når det er lagt til", () => {
    const portions = {
      source: {},
      completeFor: [],
      servedWith: [
        { side: "ris", inSource: false },
        { side: "poteter", inSource: false, alternative: true },
        { side: "sott_palegg", inSource: false },
      ],
    };
    const recipe = { servings: 2, ingredients: [], portions } as unknown as Recipe;
    const meal = withAdditions(recipe, mealAdditions(recipe.portions, "middag")!);
    expect(meal.portions?.servedWith).toEqual([{ side: "sott_palegg", inSource: false }]);
  });
});

describe("hvilket tilbehør en rett kan ha", () => {
  const messages = (...served: Partial<ServedWith>[]) =>
    RecipePortions.safeParse({
      source: {},
      servedWith: served.map((line) => ({ inSource: false, ...line })),
    }).error?.issues.map(({ message }) => message) ?? [];

  it("er høyst ett standardtilbehør for hver del, og så mange alternativer en vil", () => {
    expect(messages({ side: "ris" }, { side: "gulrot" }, { side: "sott_palegg" })).toEqual([]);
    expect(
      messages(
        { side: "ris" },
        { side: "poteter", alternative: true },
        { side: "brod", alternative: true },
      ),
    ).toEqual([]);
    expect(messages({ side: "ris" }, { side: "poteter" })).toEqual([
      expect.stringMatching(/Høyst ett standardtilbehør/u),
    ]);
  });

  it("har ikke et alternativ uten standard, med et annet formål, eller to ganger", () => {
    expect(messages({ side: "ris" }, { side: "kal", alternative: true })).toEqual([
      expect.stringMatching(/ikke noe standardtilbehør/u),
    ]);
    expect(
      messages({ side: "gulrot" }, { side: "kal", alternative: true, purpose: "servering" }),
    ).toEqual([expect.stringMatching(/samme purpose/u)]);
    expect(messages({ side: "ris" }, { side: "ris", alternative: true })).toEqual([
      expect.stringMatching(/flere ganger/u),
    ]);
  });
});

describe("tilbehøret brukeren velger", () => {
  const choices = sideChoices(
    {
      completeFor: [],
      servedWith: [
        { side: "brod", inSource: true, purpose: "servering" },
        { side: "ris", inSource: false, purpose: "servering", alternative: true },
        { side: "kal", inSource: false, purpose: "ernaering" },
        { side: "erter", inSource: false, purpose: "ernaering", alternative: true },
      ],
    },
    "middag",
  )!;
  const chosen = (sides: string[] | null, from = choices) =>
    chosenAdditions(from, sides).map(({ side }) => side);

  it("gir ett valg for hver del, med standarden først", () => {
    expect(
      choices.map(({ component, needed, options }) => [
        component,
        needed,
        options.map(({ side }) => side),
      ]),
    ).toEqual([
      ["mettende", true, ["brod", "ris"]],
      ["gronnsaker", false, ["kal", "erter"]],
    ]);
  });

  it("er standarden til noe er valgt, og ellers akkurat det som er valgt", () => {
    expect(chosen(null)).toEqual(["brod", "kal"]);
    expect(chosen(["erter", "ris"])).toEqual(["ris", "erter"]);
    expect(chosen(["ris"])).toEqual(["ris"]);
    expect(chosen([])).toEqual([]);
  });

  it("går tilbake til standarden når noe av det valgte ikke kan velges lenger", () => {
    expect(chosen(["ris", "gulrot"])).toEqual(["brod", "kal"]);
    expect(chosen(["ikke-et-tilbehør"])).toEqual(["brod", "kal"]);
  });

  it("bytter til et alternativ når brukeren ikke kan ha standarden, og dropper delen når ingenting passer", () => {
    const without = (...avoided: string[]) =>
      allowedChoices(choices, ({ side }) => !avoided.includes(side));
    expect(chosen(null, without("brod"))).toEqual(["ris", "kal"]);
    expect(chosen(["brod"], without("brod"))).toEqual(["ris", "kal"]);
    expect(chosen(null, without("brod", "ris"))).toEqual(["kal"]);
  });
});
