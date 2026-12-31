import { describe, expect, it } from "vitest";
import {
  Favorite,
  RecipeFilterPreferences,
  UserPreferences,
  UserProfile,
  defaultUserPreferences,
} from "./userAccount";

const UID = "11111111-1111-4111-8111-111111111111";
const TS = "2026-06-11T00:00:00.000Z";

describe("UserProfile (minimalt personvern)", () => {
  it("godtar id + e-post, avviser ugyldig e-post", () => {
    expect(() =>
      UserProfile.parse({ id: UID, email: "a@b.no", createdAt: TS, updatedAt: TS }),
    ).not.toThrow();
    expect(() =>
      UserProfile.parse({ id: UID, email: "ikke-epost", createdAt: TS, updatedAt: TS }),
    ).toThrow();
  });

  it("har ingen felt for navn/adresse/telefon", () => {
    const keys = Object.keys(UserProfile.shape);
    expect(keys).toEqual(["id", "email", "createdAt", "updatedAt"]);
  });
});

describe("RecipeFilterPreferences", () => {
  it("fyller fornuftige standardverdier", () => {
    const p = RecipeFilterPreferences.parse({});
    expect(p.sort).toBe("relevance");
    expect(p.sortDir).toBe("desc");
    expect(p.targetKcal).toBeNull();
    expect(p.applyTargetKcalAsDefault).toBe(false);
    expect(p.meals).toEqual([]);
    expect(p.minHealth).toBe(0);
    expect(p.minEnvironment).toBe(0);
    expect(p.minWelfare).toBe(0);
    expect(p.minEthics).toBe(0);
    expect(p.diet).toBeNull();
  });

  it("husker sortering, sorteringsretning og kcal-mål", () => {
    const p = RecipeFilterPreferences.parse({
      sort: "value-for-money",
      sortDir: "asc",
      targetKcal: 600,
      applyTargetKcalAsDefault: true,
    });
    expect(p.sort).toBe("value-for-money");
    expect(p.sortDir).toBe("asc");
    expect(p.targetKcal).toBe(600);
    expect(p.applyTargetKcalAsDefault).toBe(true);
  });

  it("leser sorteringer som er tatt ut, som den som har overtatt", () => {
    for (const sort of ["ratio-ethics", "ratio-health"])
      expect(RecipeFilterPreferences.parse({ sort, sortDir: "asc" })).toMatchObject({
        sort: "value-for-money",
        sortDir: "asc",
      });
    expect(RecipeFilterPreferences.parse({ sort: "ratio-welfare" }).sort).toBe("ratio-welfare");
  });

  it("avviser ugyldig sortering/retning og ikke-positivt kcal-mål", () => {
    expect(() => RecipeFilterPreferences.parse({ sort: "tull" })).toThrow();
    expect(() => RecipeFilterPreferences.parse({ sortDir: "opp" })).toThrow();
    expect(() => RecipeFilterPreferences.parse({ targetKcal: 0 })).toThrow();
    expect(() => RecipeFilterPreferences.parse({ targetKcal: -100 })).toThrow();
  });

  it("tåler rader fra før kostvalget, og avviser ukjent kosthold", () => {
    const old = { diets: { vegansk: false, vegetarisk: false, glutenfri: false } };
    expect(RecipeFilterPreferences.parse(old).diet).toBeNull();
    expect(RecipeFilterPreferences.parse({ diet: "vegansk" }).diet).toBe("vegansk");
    expect(() => RecipeFilterPreferences.parse({ diet: "glutenfri" })).toThrow();
  });

  it("avviser min-skårer utenfor [0,100]", () => {
    expect(() => RecipeFilterPreferences.parse({ minHealth: 120 })).toThrow();
    expect(() => RecipeFilterPreferences.parse({ minEnvironment: 120 })).toThrow();
    expect(() => RecipeFilterPreferences.parse({ minWelfare: 101 })).toThrow();
    expect(() => RecipeFilterPreferences.parse({ minEthics: -5 })).toThrow();
  });
});

describe("UserPreferences", () => {
  it("defaultUserPreferences gir tomme filtre + ingrediens-preferanser + tom pantry", () => {
    const p = defaultUserPreferences(UID, TS);
    expect(p.userId).toBe(UID);
    expect(p.ingredients.excludedCategories).toEqual([]);
    expect(p.recipeFilters.sort).toBe("relevance");
    expect(p.pantryIngredientIds).toEqual([]);
  });

  it("tar imot ingrediens-preferanser (utelat/erstatt)", () => {
    const p = UserPreferences.parse({
      userId: UID,
      updatedAt: TS,
      ingredients: {
        excludedCategories: ["kjøtt"],
        substitutions: [{ fromCategory: "kjøtt", toIngredientIds: ["ing-tofu"] }],
      },
    });
    expect(p.ingredients.excludedCategories).toEqual(["kjøtt"]);
  });
});

describe("Favorite", () => {
  it("godtar oppskrift- og ingrediens-favoritter", () => {
    for (const kind of ["recipe", "ingredient"] as const) {
      expect(() =>
        Favorite.parse({
          id: "22222222-2222-4222-8222-222222222222",
          userId: UID,
          kind,
          subjectId: UID,
          createdAt: TS,
        }),
      ).not.toThrow();
    }
  });

  it("avviser ukjent type", () => {
    expect(() =>
      Favorite.parse({ id: UID, userId: UID, kind: "annet", subjectId: UID, createdAt: TS }),
    ).toThrow();
  });
});
