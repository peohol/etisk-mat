import { describe, expect, it } from "vitest";
import {
  EMPTY_INGREDIENT_PREFERENCES,
  addDays,
  datesFrom,
  standardSides,
  type PlannedDish,
  type Recipe,
} from "@etisk-mat/domain";
import {
  committedIngredients,
  committedRecipeView,
  committedSiteRecipes,
  committedSiteViews,
} from "@/lib/committed-basis";
import { exclusionsOf } from "@/lib/exclusions";
import { plannedSides } from "@/lib/meal-calendar/sides";
import { calendarTrips } from "@/lib/shopping-list/trips";
import { proposeMenu, type MenuProposal, type ProposalInput } from "./propose";
import type { MenuPackages } from "./packages";
import { dinnerValue, menuWeights } from "./weights";
import { NO_WISHES } from "./wishes";

const MONDAY = "2027-01-04";
const recipes = committedSiteViews();
const byId = new Map(recipes.map((view) => [view.id, view]));
const idOf = (slug: string) => recipes.find((view) => view.slug === slug)!.id;

const source = {
  recipeById: new Map(committedSiteRecipes().map((recipe) => [recipe.id, recipe])),
  viewOf: committedRecipeView,
};
/** Uten kjent holdbarhet regner forslaget ikke med rester av pakker. */
const NO_PACKAGES: MenuPackages = {
  keepsDaysOf: () => undefined,
  quantityMode: undefined,
  pantry: new Set(),
};
const propose = (rest: Partial<ProposalInput> = {}) =>
  proposeMenu({
    today: MONDAY,
    packages: NO_PACKAGES,
    sides: plannedSides(source, exclusionsOf(rest.preferences ?? EMPTY_INGREDIENT_PREFERENCES)),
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
  sides: null,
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
    const dish = byId.get(idOf("falafel"))!;
    const names = dish.allIngredients.map(({ name }) => name).join();
    expect(names).toMatch(/korianderfrø|malt koriander/i);
    expect(dish.allIngredients.map(({ id }) => id)).not.toContain(fresh.id);
    const proposal = propose({
      dates: [MONDAY],
      recipes: [dish],
      preferences: { ...EMPTY_INGREDIENT_PREFERENCES, excludedIngredientIds: [fresh.id] },
    });
    expect(dinnersOf(proposal)[0]!.recipeId).toBe(dish.id);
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

describe("fiskemiddager", () => {
  // Bare disse rettene, så svarene ikke endrer seg når katalogen får flere eller billigere middager.
  const FISH = new Set([
    "fiskegryte-med-potet-paprika-og-tomat",
    "ovnsbakt-laks-med-chilisaus-ris-og-gronnsaker",
    "ovnsbakt-lysing-med-urter-og-pinjekjerner",
    "spagetti-med-laks-flotesaus-og-dill",
    "spro-ovnsbakt-laks-med-panko",
  ]);
  const OTHERS = [
    "rod-linsesuppe",
    "ris-med-svarte-bonner-tomat-og-chili",
    "koshary-med-ris-linser-makaroni-og-tomatsaus",
    "karrigryte-med-potet-og-kikerter",
    "falafel",
    "kikertgryte-med-squash-og-peanottsmor",
    "pasta-med-spinat-og-pekannotter",
  ];
  const dishes = [...FISH, ...OTHERS].map((slug) => byId.get(idOf(slug))!);
  /** Hovedråvaren er vurdert i databasen, ikke i filene, så her er den satt for hånd. */
  const assessed = dishes.map((view) => ({
    ...view,
    menuFacts: {
      mainIngredientIds: [
        FISH.has(view.slug)
          ? view.allIngredients.find(({ category }) => category === "fisk_skalldyr")!.id
          : view.allIngredients[0]!.id,
      ],
    } as unknown as NonNullable<(typeof recipes)[number]["menuFacts"]>,
  }));

  it("foreslår minst så mange som brukeren ber om, også sammen med vegetarmiddager", () => {
    const wishes = { ...NO_WISHES, fish: 3, vegetarian: 4 };
    const week = dinnersOf(propose({ wishes, recipes: assessed }));
    expect(week.filter(({ slug }) => FISH.has(slug))).toHaveLength(3);
  });

  it("tilbyr færre når vi ikke har nok", () => {
    const wishes = { ...NO_WISHES, fish: 7 };
    expect(propose({ wishes, recipes: assessed })).toMatchObject({
      status: "ingen",
      eased: [
        { label: "Nøy deg med 5 fiskemiddager", wishes: { ...wishes, fish: 5 } },
        { label: "La samme rett komme flere ganger" },
      ],
    });
  });

  // Øverst i prisanslaget, med tilbehøret: fiskemiddagene 46,9, 59, 81,2, 85 og 122,9 kr, og de billigste ellers 17,3, 21,5,
  // 23,8, 26, 27 og 33,5 kr. Tre fiskemiddager og fire andre koster 275,7 kr, altså 39,4 kr i snitt. Med to blir snittet
  // 31,6 kr, og med én 28 kr. Alle fem og to andre: 62 kr.
  // Motoren prøver 33, 37,5, 45 og 60 kr før den foreslår å fjerne grensen på 30, og svaret rundes opp til nærmeste ti.
  it.each([
    { fish: 3, maxPrice: 40, eased: null },
    { fish: 3, maxPrice: 30, eased: ["Nøy deg med 1 fiskemiddag", "Øk prisen til 50 kr"] },
    { fish: 5, maxPrice: 30, eased: ["Nøy deg med 1 fiskemiddag", "Fjern prisgrensen"] },
  ])("avgjør om $fish fiskemiddager går til høyst $maxPrice kr", ({ eased, ...asked }) => {
    const proposal = propose({ wishes: { ...NO_WISHES, ...asked }, recipes: assessed });
    if (eased === null) return expect(proposal.status).toBe("forslag");
    if (proposal.status !== "ingen") throw new Error(proposal.status);
    expect(proposal.eased.slice(0, 2).map(({ label }) => label)).toEqual(eased);
  });

  it("gjelder ikke når alle middagene skal være vegetariske", () => {
    const wishes = { ...NO_WISHES, diet: "vegetarisk" as const, fish: 2 };
    expect(propose({ wishes, recipes: assessed }).status).toBe("forslag");
  });
});

describe("hva middagene kan koste", () => {
  // Øverst i prisanslaget: linsesuppen ca. 11,2 kr og karrigryten ca. 16,1 kr. Til sammen 27,3 kr, i snitt 13,65 kr.
  const cheap = ["rod-linsesuppe", "karrigryte-med-potet-og-kikerter"].map((slug) => {
    const view = byId.get(idOf(slug))!;
    return slug === "rod-linsesuppe"
      ? { ...view, priceRangeHighNok: 11.2 }
      : { ...view, priceRangeHighNok: 16.1 };
  });
  const ask = (maxPrice: number, rest: Partial<ProposalInput> = {}) =>
    propose({
      dates: datesFrom(MONDAY, 2),
      wishes: { ...NO_WISHES, maxPrice },
      recipes: cheap,
      // Rettene alene. Prisen med tilbehør prøves under «hele måltider».
      sides: {
        mealOf: () => undefined,
        isWhole: () => true,
        sidesOf: () => undefined,
        portionOf: () => undefined,
      },
      ...rest,
    });

  it("holder snittet under beløpet, også når salt etter smak mangler pris", () => {
    expect(cheap[0]!.priceComplete).toBe(false);
    expect(dinnersOf(ask(14))).toHaveLength(2);
  });

  it("lover ikke et beløp prisanslaget kan gå over, og tilbyr et som holder", () => {
    const proposal = ask(13);
    if (proposal.status !== "ingen") throw new Error("Skulle ikke gått");
    expect(proposal.eased[0]).toEqual({
      label: "Øk prisen til 20 kr",
      wishes: { ...NO_WISHES, maxPrice: 20 },
    });
    expect(ask(20).status).toBe("forslag");
  });

  it("foreslår ikke en rett der en vare med oppgitt mengde mangler pris", () => {
    const unpriced = cheap.map((view) => ({ ...view, comparablePriceNok: undefined }));
    expect(ask(1000, { recipes: unpriced })).toMatchObject({
      status: "ingen",
      eased: [{ label: "Fjern prisgrensen" }],
    });
  });
});

describe("hele måltider", () => {
  const soup = byId.get(idOf("rod-linsesuppe"))!;
  const beans = byId.get(idOf("ris-med-svarte-bonner-tomat-og-chili"))!;
  const one = { dates: [MONDAY], recipes: [soup] };

  it("viser tilbehøret retten er regnet med, og bare når den har noe", () => {
    expect(dinnersOf(propose(one))[0]!.sides).toEqual(["brød"]);
    expect(dinnersOf(propose({ ...one, recipes: [beans] }))[0]!.sides).toEqual([]);
  });

  // Øverst i prisanslaget: linsesuppen 11,2 kr og brødet 6,1 kr, og risretten 21,5 kr. I snitt 19,4 kr, og 16,4 kr uten brødet.
  it.each([
    { maxPrice: 19, status: "ingen" },
    { maxPrice: 20, status: "forslag" },
  ])("regner med prisen på brødet når snittet skal være $maxPrice kr", ({ maxPrice, status }) => {
    const proposal = propose({
      dates: datesFrom(MONDAY, 2),
      recipes: [soup, beans],
      wishes: { ...NO_WISHES, maxPrice },
    });
    expect(proposal.status).toBe(status);
  });

  const sidesWith = (
    view: typeof soup,
    portions: Recipe["portions"],
    avoided = EMPTY_INGREDIENT_PREFERENCES,
  ) =>
    plannedSides(
      {
        ...source,
        recipeById: new Map([[view.id, { ...source.recipeById.get(view.id)!, portions }]]),
      },
      exclusionsOf(avoided),
    );

  it("gir den som ikke tåler brødet, et alternativ. Finnes ingen, foreslås ikke suppen", () => {
    expect(soup.allergens.certain).not.toContain("gluten");
    const preferences = {
      ...EMPTY_INGREDIENT_PREFERENCES,
      excludedAllergens: ["gluten" as const],
    };
    expect(dinnersOf(propose({ ...one, preferences }))[0]!.sides).toEqual(["ris"]);
    const { portions } = source.recipeById.get(soup.id)!;
    const onlyBread = { ...portions!, servedWith: standardSides(portions!.servedWith) };
    const sides = sidesWith(soup, onlyBread, preferences);
    expect(propose({ ...one, preferences, sides }).status).toBe("ingen");
  });

  it("regner med samme mengde som handlelista når brukeren har et kcal-mål", () => {
    const stew = byId.get(idOf("karrigryte-med-potet-og-kikerter"))!;
    const targetKcal = 600;
    const [dinner] = dinnersOf(propose({ dates: [MONDAY], recipes: [stew], targetKcal }));
    // Med 100 g erter har en porsjon 502 kcal og koster 14,4–26 kr. 600 / 502 er 1,2, altså 17–31 kr og 120 g erter.
    // Forslaget viser prisen avrundet til nærmeste 5.
    expect(dinner!.priceLabel).toBe("ca. 15—30 kr");

    const sides = plannedSides(source, exclusionsOf(EMPTY_INGREDIENT_PREFERENCES));
    const neededGrams = (targetKcal: number | null, ingredientId: string) =>
      calendarTrips({
        today: MONDAY,
        weekdays: [],
        dishes: [planned(MONDAY, stew.id)],
        recipeById: byId,
        sidesOf: sides.sidesOf,
        portionOf: sides.portionOf,
        purchases: [],
        pantry: new Set(),
        keepsDaysOf: () => undefined,
        quantityMode: "exact",
        targetKcal,
      })[0]!.needs[ingredientId]!.reduce((sum, { grams }) => sum + grams!, 0) / stew.servings;
    expect(neededGrams(null, "ing-frosne-erter")).toBe(100);
    expect(neededGrams(targetKcal, "ing-frosne-erter")).toBeCloseTo(120, 0);
    // En boks kikerter, 228 g, til fem: 45,6 g til hver, ganger 1,2.
    expect(neededGrams(targetKcal, "ing-hermetiske-kikerter")).toBeCloseTo(54.5, 0);
  });

  it("foreslår ikke en rett der vi ikke vet om den er en hel middag", () => {
    const sides = sidesWith(beans, undefined);
    expect(propose({ ...one, recipes: [beans], sides }).status).toBe("ingen");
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

describe("åpnede pakker", () => {
  /* Laksen med chilisaus bruker 100 g av et beger crème fraîche på 300 g, og spagettien 15 g. */
  const salmon = idOf("ovnsbakt-laks-med-chilisaus-ris-og-gronnsaker");
  const spaghetti = idOf("spagetti-med-laks-flotesaus-og-dill");
  const packages: MenuPackages = {
    ...NO_PACKAGES,
    keepsDaysOf: (id) => (id === "ing-creme-fraiche" ? 3 : undefined),
  };
  const leftoverOn = (date: string, rest: Partial<ProposalInput>) =>
    dinnersOf(
      propose({ dates: [date], keep: [{ date, recipeId: spaghetti }], packages, ...rest }),
    )[0]!.leftover;

  it("sier fra når en middag bruker resten av det som ble åpnet, også uka før", () => {
    const sunday = addDays(MONDAY, -1);
    const cooked = planned(sunday, salmon, {
      cooked: { id: crypto.randomUUID(), on: sunday, used: 0, feedback: null },
    });
    expect(leftoverOn(MONDAY, { planned: [cooked] })).toEqual([
      { name: "Crème fraîche", openedOn: sunday, checkDate: false },
    ]);
    expect(leftoverOn(addDays(sunday, 4), { planned: [cooked] })).toEqual([]);
    const unsure = { ...packages, checkDateOf: () => true };
    expect(leftoverOn(MONDAY, { planned: [cooked], packages: unsure })).toMatchObject([
      { checkDate: true },
    ]);
  });

  it("regner fra dagen retten ble laget når den står på en senere dag i perioden", () => {
    const [sunday, tuesday, wednesday, friday] = [-1, 1, 2, 4].map((day) => addDays(MONDAY, day));
    const early = planned(wednesday!, salmon, {
      cooked: { id: crypto.randomUUID(), on: sunday!, used: 0, feedback: null },
    });
    const dinners = dinnersOf(
      propose({
        dates: [tuesday!, friday!],
        keep: [tuesday!, friday!].map((date) => ({ date, recipeId: spaghetti })),
        packages,
        planned: [early],
      }),
    );
    // Begeret fra søndag holder til onsdag, så tirsdag bruker av det, mens fredag må ha et nytt.
    expect(dinners.map(({ leftover }) => leftover.map(({ openedOn }) => openedOn))).toEqual([
      [sunday],
      [],
    ]);
  });

  it("regner ikke med det som var planlagt, men ikke er laget, eller som brukeren alltid har hjemme", () => {
    const skipped = planned(addDays(MONDAY, -1), salmon);
    expect(leftoverOn(MONDAY, { planned: [skipped] })).toEqual([]);
    expect(leftoverOn(addDays(MONDAY, 1), { planned: [planned(MONDAY, salmon)] })).toHaveLength(1);
    expect(
      leftoverOn(addDays(MONDAY, 1), {
        planned: [planned(MONDAY, salmon)],
        packages: { ...packages, pantry: new Set(["ing-creme-fraiche"]) },
      }),
    ).toEqual([]);
  });
});

it("en krone som kastes, teller som en krone dyrere middag", () => {
  // 65^0,8 × 50^0,2 = 61,676 til 40 kr, og 65^0,8 × 48,766^0,2 = 61,368 til 41 kr. Delt på fire som spiser.
  expect(menuWeights("balansert", 4).wastePerNok).toBeCloseTo(0.0030758 / 4, 6);
  expect(menuWeights("pris", 4).wastePerNok).toBeGreaterThan(0.0030758 / 4);
});
