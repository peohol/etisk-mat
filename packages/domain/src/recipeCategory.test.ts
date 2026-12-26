import { describe, expect, it } from "vitest";
import {
  NO_RECIPE_CATEGORIES,
  RECIPE_CATEGORY_DIMENSIONS,
  RecipeCategories,
  countRecipeCategories,
  hasServingRole,
  matchesRecipeCategories,
  recipeCategoryGroups,
  savedCategoryChoices,
  withoutCategoryTags,
} from "./recipeCategory";

const of = (value: Partial<RecipeCategories>): RecipeCategories => ({
  ...NO_RECIPE_CATEGORIES,
  ...value,
});

const allIds = RECIPE_CATEGORY_DIMENSIONS.flatMap(({ categories }) =>
  categories.map(({ id }) => id),
);

describe("kategorilista", () => {
  it("har id-er som er unike på tvers av dimensjonene og trygge i lenker og filer", () => {
    expect(new Set(allIds).size).toBe(allIds.length);
    for (const id of allIds) expect(id).toMatch(/^[a-z]+(_[a-z]+)*$/);
  });
});

describe("RecipeCategories", () => {
  it("godtar flere verdier, og tomt måltid og tom rettstype", () => {
    expect(RecipeCategories.parse({ servingRoles: ["forrett", "smarett"] })).toEqual(
      of({ servingRoles: ["forrett", "smarett"] }),
    );
  });

  it("avviser ukjente id-er, id-er fra en annen dimensjon, gjentakelser og ukjente felt", () => {
    for (const invalid of [
      { dishTypes: ["pizza"] },
      { meals: ["suppe"] },
      { meals: ["Middag"] },
      { meals: ["middag", "middag"] },
      { roles: ["hovedrett"] },
    ]) {
      expect(RecipeCategories.safeParse(invalid).success).toBe(false);
    }
  });

  it("krever serveringsrolle for å være ferdig kategorisert", () => {
    expect(hasServingRole({})).toBe(false);
    expect(hasServingRole({ categories: of({ meals: ["middag"], dishTypes: ["suppe"] }) })).toBe(
      false,
    );
    expect(hasServingRole({ categories: of({ servingRoles: ["drikke"] }) })).toBe(true);
  });
});

it("viser norske navn i fast rekkefølge, uten tomme dimensjoner", () => {
  const groups = recipeCategoryGroups(
    of({ meals: ["kveldsmat", "frokost"], servingRoles: ["tilbehor"] }),
  );
  expect(groups.map(({ label, categories }) => [label, categories.map((c) => c.label)])).toEqual([
    ["Måltid", ["Frokost", "Kveldsmat"]],
    ["Serveringsrolle", ["Tilbehør"]],
  ]);
  expect(recipeCategoryGroups(undefined)).toEqual([]);
});

it("luker ut emneknagger som sier det samme som en kategori, og beholder resten", () => {
  const tags = ["suppe", "Tilbehør", " dip ", "saus", "pasta", "frokost", "spansk", "kald", "egg"];
  expect(withoutCategoryTags(tags)).toEqual(["spansk", "kald", "egg"]);
});

describe("lagrede filtervalg", () => {
  it("flytter «suppe» og «gryterett» fra måltid til rettstype, og dropper ukjente", () => {
    expect(savedCategoryChoices({ meals: ["middag", "suppe", "gryterett", "brunsj"] })).toEqual(
      of({ meals: ["middag"], dishTypes: ["suppe", "gryterett"] }),
    );
  });

  it("tåler manglende og ødelagte felt, og gir samme svar når det kjøres igjen", () => {
    expect(savedCategoryChoices({ meals: null, dishTypes: "suppe" })).toEqual(NO_RECIPE_CATEGORIES);
    const once = savedCategoryChoices({ meals: ["suppe"], servingRoles: ["hovedrett"] });
    expect(savedCategoryChoices(once)).toEqual(once);
  });
});

describe("filtrering og antall treff", () => {
  const recipes = {
    grot: of({ meals: ["frokost"], servingRoles: ["hovedrett"], dishTypes: ["grot"] }),
    egg: of({ meals: ["frokost", "lunsj"], servingRoles: ["hovedrett"] }),
    linsesuppe: of({
      meals: ["lunsj", "middag"],
      servingRoles: ["hovedrett"],
      dishTypes: ["suppe"],
    }),
    gryte: of({ meals: ["middag"], servingRoles: ["hovedrett"], dishTypes: ["gryterett"] }),
    matsalat: of({
      meals: ["middag"],
      servingRoles: ["hovedrett", "tilbehor"],
      dishTypes: ["salat"],
    }),
    coleslaw: of({ meals: ["middag"], servingRoles: ["tilbehor"], dishTypes: ["salat"] }),
    salsa: of({ servingRoles: ["snacks"], dishTypes: ["saus_dressing", "dipp_rore"] }),
    ukategorisert: undefined,
  };
  const matching = (chosen: Partial<RecipeCategories>) =>
    Object.entries(recipes)
      .filter(([, categories]) => matchesRecipeCategories(categories, of(chosen)))
      .map(([name]) => name);

  it("er ELLER i en gruppe, OG mellom gruppene, og ingen grense uten valg (Peders eksempler)", () => {
    expect(matching({})).toEqual(Object.keys(recipes));
    expect(matching({ meals: ["frokost", "lunsj"] })).toEqual(["grot", "egg", "linsesuppe"]);
    expect(
      matching({ meals: ["middag"], servingRoles: ["hovedrett"], dishTypes: ["salat"] }),
    ).toEqual(["matsalat"]);
    expect(matching({ meals: ["middag"], servingRoles: ["tilbehor"] })).toEqual([
      "matsalat",
      "coleslaw",
    ]);
    expect(matching({ dishTypes: ["suppe", "gryterett"] })).toEqual(["linsesuppe", "gryte"]);
  });

  it("teller med valgene i de andre gruppene, men ikke i kategoriens egen", () => {
    const all = Object.values(recipes).map((categories) => ({ categories }));
    expect(countRecipeCategories(all, of({ meals: ["middag"] }))).toEqual({
      // Upåvirket av «middag»: leseren ser hva frokost og lunsj ville gitt.
      meals: { frokost: 2, lunsj: 2, middag: 4 },
      servingRoles: { hovedrett: 3, tilbehor: 2 },
      dishTypes: { suppe: 1, gryterett: 1, salat: 2 },
    });
    expect(
      countRecipeCategories(all, of({ meals: ["middag"], servingRoles: ["tilbehor"] })),
    ).toEqual({
      meals: { middag: 2 },
      servingRoles: { hovedrett: 3, tilbehor: 2 },
      dishTypes: { salat: 2 },
    });
  });
});
