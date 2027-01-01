import { describe, expect, it } from "vitest";
import { PORTION_REFERENCE_VERSION, type PortionReference } from "./portionReference";
import {
  cookedGramsPerServing,
  expectedKcal,
  kcalPerServing,
  personalPortion,
  personalPortionFactor,
  personalPortionOfUnknown,
  portionProblems,
  portionSignals,
  suggestedServings,
  type PortionCase,
} from "./portionControl";
import type { RecipePortions } from "./recipePortions";

/* Tallene er regnet ut for hånd. Grensene er valgt for testen og er ikke de vedtatte. */
const references: PortionReference = {
  meals: {
    middag: { low: 400, reference: 600, high: 800 },
    mellommaltid: { low: 100, reference: 200, high: 300 },
  },
  mainPartShare: { low: 0.5, reference: 0.6, high: 0.75 },
  cookedGrams: { selvstendig: { low: 300, reference: 450, high: 700 } },
};
const dish = (over: Partial<PortionCase> = {}): PortionCase => ({
  servings: 4,
  energy: { sharedKcal: 1200, perPersonKcal: 0 },
  cookedGrams: { low: 1400, high: 1600 },
  mealPart: "selvstendig",
  primaryMeal: "middag",
  ...over,
});

describe("porsjonskontrollen", () => {
  it("regner det hver person får uansett, for seg", () => {
    // 1200 / 4 = 300, pluss 200 kcal ris per person.
    expect(kcalPerServing({ sharedKcal: 1200, perPersonKcal: 200 }, 4)).toBe(500);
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

  it("måler avstanden fra kildens antall, men veier maten for antallet tallene gjelder", () => {
    // 1600 g og 800 kcal deles, og hver får 150 g ris med 190 kcal. Tallene er for fire: 1600 + 4 × 150 = 2200 g.
    // Kilden sier 2. 3 gir 1600 / 3 + 150 = 683 g, over de vedtatte 600. 4 gir 550 g og 390 kcal, nok for en vannrik rett.
    const stew = dish({
      servings: 4,
      energy: { sharedKcal: 800, perPersonKcal: 190 },
      cookedGrams: { low: 2200, high: 2200 },
      cookedPerPersonGrams: 150,
    });
    expect(suggestedServings(stew, undefined, 2)).toEqual({ servings: 4, accepted: [] });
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
    expect(expectedKcal({ ...stew, sides: { needed: 250, all: 250 } }, references)).toEqual({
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

  it("krever et måltid uten det anbefalte tilbehøret, og ikke for mye med", () => {
    // Ovnsbakt torsk (#1106): 800 kcal i alt, fem porsjoner i kilden. Ris (178 kcal) må til, og brokkoli (26) anbefales.
    const cod = dish({
      energy: { sharedKcal: 800, perPersonKcal: 0 },
      cookedGrams: undefined,
      mealPart: "trenger_tilbehor",
      sides: { needed: 178, all: 204 },
    });
    // Nedre grense uten brokkoli: 400 − 178. Øvre med alt: 800 − 204.
    expect(expectedKcal(cod)).toEqual({ low: 222, reference: 396, high: 596 });
    // 800 / 4 = 200 er for lite, og 800 / 3 = 267 er nok.
    expect(suggestedServings(cod, undefined, 5)).toEqual({ servings: 3, accepted: [] });
    // Må alt til, er 400 − 204 = 196 nok, og da holder 200.
    const allNeeded = { ...cod, sides: { needed: 204, all: 204 } };
    expect(suggestedServings(allNeeded, undefined, 5)).toEqual({ servings: 4, accepted: [] });
    // Er bare noe anbefalt kjent, gjelder den vanlige andelen: 45–70 % av 400–800.
    expect(expectedKcal({ ...cod, sides: { needed: 0, all: 26 } })).toMatchObject({
      low: 180,
      high: 560,
    });
  });

  describe("kcal-målet", () => {
    /** 75 g per person, så taket ikke slår inn. */
    const light = { cookedGrams: { low: 300, high: 300 } };
    const factor = (over: Partial<PortionCase>, target: number | null = 720) =>
      personalPortionFactor(target, personalPortion(dish(over), references));

    it("gjelder måltidet, ikke hver rett", () => {
      // Helt måltid på 300 kcal: 720 / 300. Med 180 kcal ris ved siden av: 720 / 480.
      expect(factor(light)).toBeCloseTo(2.4);
      expect(
        factor({ ...light, mealPart: "trenger_tilbehor", sides: { needed: 180, all: 180 } }),
      ).toBeCloseTo(1.5);
      // Tilbehøret selv, og en hoveddel med ukjent tilbehør til middag: 720 / 600.
      expect(factor({ mealPart: "trenger_tilbehor" })).toBeCloseTo(1.2);
      expect(factor({ mealPart: "tilbehor" })).toBeCloseTo(1.2);
    });

    it("regner en hoveddel med ukjent tilbehør mot sitt eget måltid, men ikke tilbehør og snacks", () => {
      const snack = { primaryMeal: "mellommaltid" } as const;
      // 200 kcal er vanlig for et mellommåltid: 300 / 200. Et kakestykke følger middagen: 600 / 600.
      expect(factor({ mealPart: "trenger_tilbehor", ...snack }, 300)).toBeCloseTo(1.5);
      expect(factor({ mealPart: "annet", ...snack }, 600)).toBe(1);
    });

    it("gjør aldri tilbehør mindre enn halvparten", () => {
      expect(factor({ mealPart: "tilbehor" }, 360)).toBeCloseTo(0.6);
      expect(factor({ mealPart: "tilbehor" }, 200)).toBe(0.5);
      expect(factor({}, 90)).toBeCloseTo(0.3);
    });

    it("stopper når porsjonen blir for mye mat, men gjør aldri oppskriftens egen mindre", () => {
      // 1500 g på fire er 375 g. Høyeste vanlige vekt er 700 g, og 1,5 ganger det er 1050 g: 1050 / 375 = 2,8.
      expect(factor({}, 800)).toBeCloseTo(800 / 300);
      expect(factor({}, 900)).toBeCloseTo(2.8);
      // Rettens egen vanlige vekt går foran: 300 / 375 er under 1.
      expect(factor({ typicalGrams: { low: 100, high: 200 } }, 900)).toBe(1);
      expect(factor({ typicalGrams: { low: 100, high: 200 } }, 150)).toBeCloseTo(0.5);
      // Uten vekt stopper den ved det dobbelte.
      expect(factor({ cookedGrams: undefined }, 900)).toBe(2);
      expect(personalPortionFactor(900, personalPortionOfUnknown(300))).toBe(2);
      expect(personalPortionFactor(450, personalPortionOfUnknown(300))).toBe(1.5);
    });

    it("endrer ikke noe uten et gyldig mål, eller når energien er ukjent", () => {
      for (const target of [null, 0, -100, Number.NaN, Infinity])
        expect(factor({}, target)).toBe(1);
      expect(personalPortionFactor(600, null)).toBe(1);
      expect(factor({ energy: { sharedKcal: 0, perPersonKcal: 0 } })).toBe(1);
    });
  });
});

describe("det som gjenstår før porsjonen er avgjort", () => {
  /** 2400 kcal i fire porsjoner er 600 hver, midt i middagsintervallet på 400–800. */
  const facts = {
    energy: { sharedKcal: 2400, perPersonKcal: 0 },
    cookedPerPersonGrams: 0,
    sides: { needed: 0, all: 0 },
  };
  const review = {
    servings: 4,
    reason: "Vanlig middag.",
    certainty: "høy" as const,
    reference: PORTION_REFERENCE_VERSION,
  };
  const dish = (portions?: Partial<RecipePortions>, servings = 4) => ({
    servings,
    categories: {
      meals: ["lunsj" as const, "middag" as const],
      servingRoles: ["hovedrett" as const],
      dishTypes: [],
    },
    ...(portions ? { portions: { source: {}, ...portions } } : {}),
  });
  const codes = (...args: Parameters<typeof portionProblems>) =>
    portionProblems(...args).map(({ code, blocking }) => (blocking ? code : `${code}*`));
  const complete = { review, completeFor: ["middag" as const] };

  it("er ingenting når retten er vurdert og innenfor", () => {
    expect(codes(dish(complete), facts)).toEqual([]);
  });

  it("melder at vurderingen mangler, eller gjelder et annet antall", () => {
    expect(codes(dish(), facts)).toEqual(["not_reviewed", "complete_for_missing"]);
    expect(codes(dish(complete, 5), facts)).toEqual(["not_reviewed"]);
    const old = { ...review, reference: "portion-reference@0.9.0" };
    expect(codes(dish({ ...complete, review: old }), facts)).toEqual(["reference_changed*"]);
  });

  it("vil vite hva retten spises med når den ikke er et helt måltid", () => {
    // Bare hel lunsj, men porsjonen vurderes mot middag: 45–70 % av 400–800 er 180–560 kcal, og 600 er over.
    const lunch = { review, completeFor: ["lunsj" as const] };
    expect(codes(dish(lunch), facts)).toEqual(["served_with_missing", "mye energi"]);
    // Med ris på 180 kcal er plassen til retten 220–620, og 600 er innenfor.
    const servedWith = [{ side: "ris" as const, inSource: true }];
    expect(
      codes(dish({ ...lunch, servedWith }), { ...facts, sides: { needed: 180, all: 180 } }),
    ).toEqual([]);
    // Bare noe som anbefales, gjør den ikke til et måltid.
    const recommended = [{ side: "kal" as const, inSource: false, purpose: "ernaering" as const }];
    expect(codes(dish({ ...lunch, servedWith: recommended }), facts)).toContain(
      "served_with_missing",
    );
    const swap = { side: "gulrot" as const, inSource: false, alternative: true as const };
    expect(codes(dish({ ...lunch, servedWith: [...recommended, swap] }), facts)).toContain(
      "served_with_missing",
    );
  });

  it("godtar et avvik ved navn, men melder et nytt", () => {
    // 1400 / 4 = 350 er under 400.
    const little = { ...facts, energy: { sharedKcal: 1400, perPersonKcal: 0 } };
    expect(codes(dish(complete), little)).toEqual(["lite energi"]);
    const accepted = { signals: ["lite energi" as const], reason: "Vannrik." };
    const reviewed = { ...complete, review: { ...review, accepted } };
    expect(codes(dish(reviewed), little)).toEqual([]);
    // 3600 / 4 = 900 er over 800.
    const much = { ...facts, energy: { sharedKcal: 3600, perPersonKcal: 0 } };
    expect(codes(dish(reviewed), much)).toEqual(["mye energi"]);
  });

  it("sier fra når energien er ukjent, i stedet for å gjette", () => {
    expect(codes(dish(complete), { ...facts, energy: null })).toEqual(["energy_unknown*"]);
  });

  it("veier retten mot det den består av", () => {
    // Suppe: 350 g ± 50 % er 175–525. 2400 / 4 = 600 g er for mye, og 2000 / 4 = 500 g er innenfor.
    const soup = (grams: number) =>
      dish({
        ...complete,
        review: {
          ...review,
          weighedAs: ["suppe"],
          cookedGrams: { low: grams, high: grams, basis: "Test." },
        },
      });
    expect(codes(soup(2400), facts)).toEqual(["mye mat"]);
    expect(codes(soup(2000), facts)).toEqual([]);
  });
});
