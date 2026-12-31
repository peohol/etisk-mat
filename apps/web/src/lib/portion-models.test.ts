import { describe, expect, it } from "vitest";
import { committedSiteRecipes } from "@/lib/committed-basis";
import type { PortionAssessment } from "@/lib/portion-assessment";
import {
  cookedGramsPerServing,
  corrected,
  energyNormalizedServings,
  expectedKcal,
  kcalPerServing,
  personalFactor,
  portionSignals,
  suggestedServings,
  withServings,
  type PortionCase,
} from "@/lib/portion-models";

/* Tallene er regnet ut for hånd. Grensene er valgt for testen og er ikke de i utredningen. */
const references: PortionAssessment["references"] = {
  meals: {
    middag: { low: 400, reference: 600, high: 800 },
    mellommaltid: { low: 100, reference: 200, high: 300 },
  },
  mainPartShare: { low: 0.5, reference: 0.6, high: 0.75 },
  cookedGrams: { selvstendig: { low: 300, reference: 450, high: 700 } },
  basis: "Testtall.",
};
const dish = (over: Partial<PortionCase> = {}): PortionCase => ({
  servings: 4,
  energy: { sharedKcal: 1200, perPersonKcal: 0 },
  cookedGrams: { low: 1400, high: 1600 },
  mealPart: "selvstendig",
  primaryMeal: "middag",
  ...over,
});

describe("porsjonsmodellene", () => {
  it("regner det hver person får uansett, for seg", () => {
    // 1200 / 4 = 300, pluss 200 kcal ris per person.
    expect(kcalPerServing({ sharedKcal: 1200, perPersonKcal: 200 }, 4)).toBe(500);
    // 1200 / 3 + 200 = 600 er akkurat referansen.
    expect(
      energyNormalizedServings({ sharedKcal: 1200, perPersonKcal: 200 }, references.meals.middag!),
    ).toBe(3);
  });

  it("venter mindre energi av en rett som trenger tilbehør, og ingenting av tilbehør og forretter", () => {
    const expected = (mealPart: PortionCase["mealPart"], primaryMeal: PortionCase["primaryMeal"]) =>
      expectedKcal({ mealPart, primaryMeal }, references);
    expect(expected("trenger_tilbehor", "middag")).toEqual({ low: 200, reference: 360, high: 600 });
    expect(expected("tilbehor", "middag")).toBeNull();
    expect(expected("annet", "middag")).toBeNull();
    expect(expected("annet", "mellommaltid")).toEqual(references.meals.mellommaltid);
    expect(expected("selvstendig", undefined)).toBeNull();
  });

  it("gir signal på energi og vekt hver for seg", () => {
    // 300 kcal og 350–400 g: lite energi, men nok mat.
    expect(portionSignals(dish(), references)).toEqual(["lite energi"]);
    // 1200 kcal og 1400–1600 g i én porsjon.
    expect(portionSignals(dish(), references, 1)).toEqual(["mye energi", "mye mat"]);
    // 600 kcal, men minst 700 g: akkurat innenfor.
    expect(portionSignals(dish(), references, 2)).toEqual([]);
  });

  it("godtar litt mindre energi i et helt måltid som veier minst 450 g", () => {
    // Grensen er 0,85 × 400 = 340 kcal, og midten av 440–460 g er akkurat 450.
    const stew = (kcal: number, over: Partial<PortionCase> = {}) =>
      portionSignals(
        dish({
          servings: 1,
          energy: { sharedKcal: kcal, perPersonKcal: 0 },
          cookedGrams: { low: 440, high: 460 },
          ...over,
        }),
        references,
      );
    expect(stew(341)).toEqual([]);
    expect(stew(339)).toEqual(["lite energi"]);
    expect(stew(341, { cookedGrams: { low: 430, high: 460 } })).toEqual(["lite energi"]);
    // Uten kjent vekt gjelder den vanlige grensen.
    expect(stew(341, { cookedGrams: undefined })).toEqual(["lite energi"]);
  });

  it("lar tilbehøret per person følge antallet når den ferdige maten veies", () => {
    // 1500 g til fire, med 150 g ris til hver: 900 g gryte deles, og risen følger personen.
    const portion = dish({ cookedGrams: { low: 1500, high: 1700 }, cookedPerPersonGrams: 150 });
    expect(cookedGramsPerServing(portion, 4)).toEqual({ low: 375, high: 425 });
    // 900 / 2 + 150 = 600 og 1100 / 2 + 150 = 700.
    expect(cookedGramsPerServing(portion, 2)).toEqual({ low: 600, high: 700 });
  });

  it("gir ikke signal på vekt når bare en del av anslaget er utenfor", () => {
    expect(
      portionSignals(dish({ servings: 2, cookedGrams: { low: 500, high: 700 } }), references),
    ).toEqual([]);
  });

  it("lar kildens antall stå når det går klar, og foreslår ellers det nærmeste", () => {
    expect(suggestedServings(dish({ servings: 2 }), references)).toEqual({
      servings: 2,
      accepted: [],
    });
    // 4 gir 300 kcal. 3 gir 400 kcal og 467–533 g.
    expect(suggestedServings(dish(), references)).toEqual({ servings: 3, accepted: [] });
  });

  it("lar en vannrik rett være energifattig, og en energitett være liten", () => {
    // 100 kcal og 2 kg: 400 kcal ville krevd fire oppskrifter. Kildens fire tallerkener på 500 g står.
    const soup = dish({
      energy: { sharedKcal: 100, perPersonKcal: 0 },
      cookedGrams: { low: 2000, high: 2000 },
    });
    expect(suggestedServings(soup, references)).toEqual({ servings: 4, accepted: ["lite energi"] });
    // 2400 kcal på 400 g: nok mat til én gir 2400 kcal, så energien bestemmer. 3 × 800 kcal er nærmest kilden.
    const dense = dish({
      servings: 1,
      energy: { sharedKcal: 2400, perPersonKcal: 0 },
      cookedGrams: { low: 400, high: 400 },
    });
    expect(suggestedServings(dense, references)).toEqual({ servings: 3, accepted: ["lite mat"] });
  });

  it("velger færrest avvik når ingen antall går klar", () => {
    // 600 kcal på 300 g, delt på 3 i kilden (200 kcal og 100 g).
    const small = dish({
      servings: 3,
      energy: { sharedKcal: 600, perPersonKcal: 0 },
      cookedGrams: { low: 250, high: 290 },
    });
    // Vekten er for lav for alle antall, men energien er i orden bare for én porsjon.
    expect(suggestedServings(small, references)).toEqual({ servings: 1, accepted: ["lite mat"] });
  });

  it("finner alltid et helt antall når øvre grense er minst det dobbelte av nedre", () => {
    for (let sharedKcal = 400; sharedKcal <= 8000; sharedKcal += 50) {
      const energyOnly = dish({ energy: { sharedKcal, perPersonKcal: 0 }, cookedGrams: undefined });
      expect(suggestedServings(energyOnly, references)?.accepted).toEqual([]);
    }
  });

  it("trekker fra kjent tilbehør og bruker vekten for typen rett når den finnes", () => {
    const stew = { mealPart: "trenger_tilbehor", primaryMeal: "middag" } as const;
    expect(expectedKcal({ ...stew, sidesKcal: 250 }, references)).toEqual({
      low: 150,
      reference: 350,
      high: 550,
    });
    // En omelett på 125–150 g er vanlig selv om et helt måltid ellers veier mer.
    const omelette = dish({
      servings: 1,
      energy: { sharedKcal: 420, perPersonKcal: 0 },
      cookedGrams: { low: 125, high: 150 },
    });
    expect(portionSignals(omelette, references)).toEqual(["lite mat"]);
    expect(
      portionSignals({ ...omelette, typicalGrams: { low: 100, high: 250 } }, references),
    ).toEqual([]);
  });

  it("lar kcal-målet gjelde måltidet, ikke hver rett", () => {
    const factor = (over: Partial<PortionCase>) =>
      personalFactor(720, dish(over), references.meals.middag!);
    // Helt måltid på 300 kcal: 720 / 300. Med 180 kcal ris ved siden av: 720 / 480.
    expect(factor({})).toBeCloseTo(2.4);
    expect(factor({ mealPart: "trenger_tilbehor", sidesKcal: 180 })).toBeCloseTo(1.5);
    // Ukjent tilbehør, og tilbehøret selv: 720 / 600.
    expect(factor({ mealPart: "trenger_tilbehor" })).toBeCloseTo(1.2);
    expect(factor({ mealPart: "tilbehor" })).toBeCloseTo(1.2);
  });
});

describe("rettede og omdelte oppskrifter", () => {
  const recipes = committedSiteRecipes();
  const withPerPerson = recipes.find(({ ingredients }) =>
    ingredients.some(({ gramPerServing }) => gramPerServing !== undefined),
  )!;

  it("lar mengden per person følge antallet, og resten stå", () => {
    const doubled = withServings(withPerPerson, withPerPerson.servings * 2);
    doubled.ingredients.forEach((line, index) => {
      const before = withPerPerson.ingredients[index]!;
      expect(line.canonicalQuantity ?? 0).toBeCloseTo(
        (before.canonicalQuantity ?? 0) * (before.gramPerServing === undefined ? 1 : 2),
      );
    });
  });

  it("retter bare linjen som er nevnt, og sletter etter plassen i den opprinnelige lista", () => {
    const recipe = recipes[0]!;
    const fixed = corrected(recipe, [
      { type: "remove", line: 0 },
      { type: "grams", line: 1, value: 123 },
    ]);
    expect(fixed.ingredients).toHaveLength(recipe.ingredients.length - 1);
    expect(fixed.ingredients[0]).toMatchObject({
      ingredientId: recipe.ingredients[1]!.ingredientId,
      canonicalQuantity: 123,
    });
    expect(fixed.ingredients.slice(1)).toEqual(recipe.ingredients.slice(2));
    expect(() => corrected(recipe, [{ type: "remove", line: 999 }])).toThrow("999");
  });
});
