import { describe, expect, it } from "vitest";
import {
  lineEdibleFraction,
  LineEdibleWeight,
  lineEdibleWeight,
  lineNoteText,
  lineWeightIncludesInedible,
  lineWeightIncludesLiquid,
  needsEdibleWeightDecision,
} from "./edibleWeight";
import type { Ingredient } from "./ingredient";
import { Recipe, RecipeIngredient, withoutModelDecisions } from "./recipe";
import {
  acceptsReviewDecision,
  edibleWeightPayload,
  resolutionActionsForIssueKind,
  ReviewResolution,
} from "./reviewIssue";
import { detectUncertainEdibleWeightReviewIssues } from "./reviewIssueDetection";
import { planReviewResolutions } from "./reviewResolutionPlan";

const line = (overrides: Record<string, unknown> = {}) =>
  RecipeIngredient.parse({
    ingredientId: "ing-reker",
    displayQuantity: 500,
    displayUnit: "g",
    canonicalQuantity: 500,
    canonicalUnit: "g",
    optional: false,
    ...overrides,
  });

describe("lineWeightIncludesInedible", () => {
  it.each([
    { note: "med skall" },
    { note: "veid med skallet på" },
    { form: "uskrelt" },
    { condition: "upillede" },
    { sourceLines: ["500 g shrimp, shell-on"] },
    { sourceLines: ["500 g bone-in chicken"] },
    { note: "inkl. bein" },
  ])("vekten er med det som ikke spises: %o", (overrides) => {
    expect(lineWeightIncludesInedible(line(overrides))).toBe(true);
  });

  it.each([
    {},
    { note: "uten skall" },
    { note: "med skallet fjernet" },
    { condition: "pillede" },
    { sourceLines: ["500 g peeled shrimp"] },
    { note: "skrelt og i terninger" },
  ])("vanlige linjer rettes: %o", (overrides) => {
    expect(lineWeightIncludesInedible(line(overrides))).toBe(false);
  });

  it("gjelder bare oppgitt vekt eller volum, ikke antall", () => {
    const pieces = line({
      displayQuantity: 2,
      displayUnit: "stk",
      canonicalQuantity: undefined,
      canonicalUnit: undefined,
      note: "med skall",
    });
    expect(lineWeightIncludesInedible(pieces)).toBe(false);
  });
});

describe("lineEdibleWeight (#868)", () => {
  it("avgjørelsen på linjen går foran ingrediensens andel", () => {
    const decided = line({ note: "med bein", edibleWeight: { fraction: 0.74, foodId: "03.332" } });
    expect(lineEdibleWeight(decided, { edibleFraction: 0.66 })).toEqual({
      basis: "gross",
      fraction: 0.74,
    });
    const allEdible = line({ note: "med skinn", edibleWeight: { fraction: 1 } });
    expect(lineEdibleWeight(allEdible, { edibleFraction: 0.66 })).toEqual({ basis: "edible" });
  });

  it("uten avgjørelse gjelder ingrediensens andel bare når oppskriften sier at vekten er med bein", () => {
    const facts = { edibleFraction: 0.66 };
    expect(lineEdibleWeight(line(), facts)).toEqual({ basis: "edible" });
    expect(lineEdibleWeight(line({ note: "med bein" }), facts)).toEqual({
      basis: "gross",
      fraction: 0.66,
    });
  });

  it("mangler andelen, er vekten ukjent, aldri 100 %", () => {
    const bone = line({ note: "med bein" });
    expect(lineEdibleWeight(bone, {})).toEqual({ basis: "gross" });
    // En renset vare (100 %) sier ingenting om en linje med bein.
    expect(lineEdibleWeight(bone, { edibleFraction: 1 })).toEqual({ basis: "gross" });
    expect(lineEdibleWeight(bone, undefined)).toEqual({ basis: "gross" });
  });

  it("gram regnet ut fra Matvaretabellens stykkvekt er alt uten skall", () => {
    const eggs = line({
      displayQuantity: 2,
      displayUnit: "stk",
      canonicalQuantity: 110,
      note: "med skall",
    });
    expect(lineEdibleWeight(eggs, { edibleFraction: 0.88, gramPerPiece: 55 })).toEqual({
      basis: "edible",
    });
    // Oppgir kilden vekten selv, er den med skall.
    expect(lineEdibleWeight(eggs, { edibleFraction: 0.88, gramPerPiece: 60 })).toMatchObject({
      basis: "gross",
    });
  });

  it("en bakepotet er veid med skallet: prisen gjelder hele vekten, og er den skrelt, spises mindre", () => {
    const bakingPotato = { gramPerPiece: 369, eatenWithPeel: true as const };
    const facts = {
      edibleFraction: 0.82,
      gramPerPiece: 100,
      variantWeights: [{ name: "bakepotet", words: ["bakepotet", "bakepoteter"], ...bakingPotato }],
    };
    const potatoes = (note: string, extra: object = {}) => {
      const pieces = { displayQuantity: 2, displayUnit: "stk", canonicalQuantity: 738 };
      const item = line({ note, ...pieces, ...extra });
      return [lineEdibleWeight(item, facts), lineEdibleFraction(item, facts, new Map())];
    };
    const edible = { basis: "edible" };
    const peeled = { basis: "gross", fraction: 0.82 };
    expect(potatoes("bakepoteter")).toEqual([edible, 1]);
    for (const note of ["ikke skrelt", "uskrelte", "trenger ikke å skrelles", "med skall"])
      expect(potatoes(`bakepoteter, ${note}`)).toEqual([edible, 1]);
    expect(potatoes("bakepoteter, skrelte")).toEqual([peeled, 0.82]);
    // Står vekten i oppskriften, er den det som spises. En skrelt potet må da kjøpes større.
    const grams = { displayQuantity: 500, displayUnit: "g", canonicalQuantity: 500 };
    expect(potatoes("bakepotet", grams)).toEqual([edible, 1]);
    expect(potatoes("bakepotet, uskrelt", grams)).toEqual([edible, 1]);
    expect(potatoes("bakepotet, skrelt", grams)).toEqual([edible, 0.82]);
    // Vanlige poteter har stykkvekt uten skall.
    expect(potatoes("vaskede", { canonicalQuantity: 200 })).toEqual([edible, 0.82]);
  });

  it("avgjørelsen gjelder bare en vekt i gram, og settes aldri av en modell", () => {
    const edibleWeight = { fraction: 0.74 };
    const ml = { displayUnit: "ml", canonicalUnit: "ml", edibleWeight };
    expect(() => line(ml)).toThrow(/vekt i gram/);
    expect(
      withoutModelDecisions(recipeOf([line({ edibleWeight })])).ingredients[0]!.edibleWeight,
    ).toBeUndefined();
  });
});

const CHICKEN_LINE = {
  ingredientId: "ing-kylling",
  displayQuantity: 1350,
  canonicalQuantity: 1350,
  note: "uten skinn",
  form: "i deler",
  sourceLines: ["3 lbs (1350 g), chicken parts with skin removed"],
};

describe("needsEdibleWeightDecision (#868)", () => {
  const meat = { canonicalName: "Kylling", category: "kjøtt" as const };
  const seafood = { canonicalName: "Fisk", category: "fisk_skalldyr" as const };
  const from = (source: string, extra: object = {}) => line({ sourceLines: [source], ...extra });

  it("kyllingdeler i kyllinggryten må avgjøres", () => {
    expect(needsEdibleWeightDecision(line(CHICKEN_LINE), meat)).toBe(true);
  });

  it.each([
    "2 kg whole chicken",
    "1 kg chicken thighs",
    "800 g kyllinglår",
    "1 kg lammeskanker",
    "700 g svinekoteletter",
    "1 kg lamb shanks",
    "500 g chicken, cut into pieces",
    "1 kylling (ca. 1200 g)",
    "1 (3 lb) chicken, cut up",
    "1 (3 lb) broiler-fryer chicken, cut up",
  ])("kan være med bein: %s", (source) => {
    expect(needsEdibleWeightDecision(from(source), meat)).toBe(true);
  });

  it.each([
    "500 g boneless chicken thighs",
    "500 g kyllinglår uten skinn og bein",
    "500 g benfrie svinekoteletter",
    "600 g lårfilet",
    "400 g kjøttdeig",
    "500 g ground beef",
    "500 g chicken breast",
    "2 chicken breasts (500 g)",
    "400 g kylling",
    "1 and 1/2 lb beef stew meat",
    "500 g beef, cut into cubes",
    "500 g chopped bacon",
  ])("er uten bein, eller sier ingenting om det: %s", (source) => {
    expect(needsEdibleWeightDecision(from(source), meat)).toBe(false);
  });

  it.each([
    "1 kg blåskjell",
    "1 kg rensede blåskjell",
    "1 kg blåskjell, renset og skrubbet",
    "1 kg hel ørret, renset",
    "1 whole trout",
    "2 makrell (à 300 g)",
    "500 g ferske reker",
  ])("fisk og skalldyr kan være med bein eller skall: %s", (source) => {
    expect(needsEdibleWeightDecision(from(source), seafood)).toBe(true);
  });

  it.each(["300 g pillede reker", "300 g reker uten skall", "400 g blåskjell uten skall"])(
    "skallet er fjernet: %s",
    (source) => {
      expect(needsEdibleWeightDecision(from(source), seafood)).toBe(false);
    },
  );

  it("filet uten bein må ikke avgjøres", () => {
    expect(
      needsEdibleWeightDecision(
        from("4 ea. (24 ounces) skinless wild salmon fillets, pin bones removed"),
        seafood,
      ),
    ).toBe(false);
  });

  it("andre varer meldes bare når oppskriften selv sier at vekten er med skall", () => {
    const melon = { canonicalName: "Vannmelon", category: "frukt" as const };
    expect(needsEdibleWeightDecision(from("1 whole watermelon"), melon)).toBe(false);
    expect(needsEdibleWeightDecision(line({ note: "med skall" }), melon)).toBe(true);
  });

  it("en avgjort linje, og en linje uten vekt, meldes ikke", () => {
    const decided = line({ ...CHICKEN_LINE, edibleWeight: { fraction: 1 } });
    expect(needsEdibleWeightDecision(decided, meat)).toBe(false);
    const counted = RecipeIngredient.parse({
      ingredientId: "ing-kylling",
      displayQuantity: 1,
      displayUnit: "stk",
      note: "hel",
    });
    expect(needsEdibleWeightDecision(counted, meat)).toBe(false);
  });
});

const TS = "2026-12-28T05:00:00.000Z";
function recipeOf(ingredients: unknown[]): Recipe {
  return Recipe.parse({
    id: "recipe-test",
    title: "Kyllinggryte",
    slug: "test",
    servings: 4,
    ingredients,
    steps: ["Kok alt."],
    source: { id: "srcmeta", sourceType: "other", title: "Kilde", retrievedAt: TS },
    isExampleData: false,
    createdAt: TS,
    updatedAt: TS,
  });
}

describe("avgjørelsen om vekt med bein (#868)", () => {
  const recipe = recipeOf([line(CHICKEN_LINE), line({ ingredientId: "ing-salt" })]);
  const ingredient = (canonicalName: string, category: string) =>
    ({ canonicalName, category }) as Ingredient;
  const ingredientsById = new Map([
    ["ing-kylling", ingredient("Kylling", "kjøtt")],
    ["ing-salt", ingredient("Salt", "krydder_urter")],
  ]);
  const detect = (input: Recipe) =>
    detectUncertainEdibleWeightReviewIssues("kandidat", input, ingredientsById, TS);
  const [issue] = detect(recipe);
  const decide = (structuredPayload: Record<string, unknown>, to: Recipe = recipe) =>
    planReviewResolutions(
      to,
      [issue!],
      [
        ReviewResolution.parse({
          id: "res-1",
          issueId: issue!.id,
          action: "set_edible_weight",
          structuredPayload,
          createdAt: TS,
          updatedAt: TS,
        }),
      ],
      TS,
    );
  const PARTS = { fraction: 0.74, foodId: "03.332" };

  it("blir én sak som stopper publisering, og som bare kan løses ved å avgjøre den", () => {
    expect(detect(recipe)).toHaveLength(1);
    expect(issue).toMatchObject({
      kind: "uncertain_edible_weight",
      severity: "blocker",
      linePosition: 0,
      context: { statedGrams: 1350 },
    });
    expect(resolutionActionsForIssueKind("uncertain_edible_weight")).toEqual(["set_edible_weight"]);
    expect(acceptsReviewDecision("published", issue!)).toBe(true);
  });

  it("legges på linjen, beholder mengden, gir ny skåring, og meldes ikke igjen", () => {
    const plan = decide(edibleWeightPayload(PARTS, recipe.ingredients[0]!));
    expect(plan.recipe.ingredients[0]).toMatchObject({
      displayQuantity: 1350,
      edibleWeight: PARTS,
    });
    expect(plan.recipe.ingredients[1]).toEqual(recipe.ingredients[1]);
    expect(plan.requeue).toBe(true);
    expect(plan.resolvedIssueIds).toEqual([issue!.id]);
    expect(detect(plan.recipe)).toEqual([]);
    const allEdible = decide(edibleWeightPayload({ fraction: 1 }, recipe.ingredients[0]!));
    expect(detect(allEdible.recipe)).toEqual([]);
  });

  it("innføres ikke uten kilde for andelen, eller når linjen er en annen", () => {
    expect(decide({ fraction: 0.74 }).outcomes[0]).toMatchObject({ applied: false });
    expect(decide({ fraction: 0, foodId: "03.332" }).outcomes[0]).toMatchObject({ applied: false });
    const moved = recipeOf([line({ ingredientId: "ing-salt" }), line(CHICKEN_LINE)]);
    const plan = decide(edibleWeightPayload(PARTS, recipe.ingredients[0]!), moved);
    expect(plan.outcomes[0]).toMatchObject({ applied: false });
    expect(plan.recipe).toEqual(moved);
  });
});

describe("hermetikk oppgitt med væsken i boksen (#910)", () => {
  const BEANS = "1 can (15 oz) black beans, drained";
  const beans = { canonicalName: "Svarte bønner", category: "belgfrukt" as const };
  const can = (source: string, extra: object = {}) =>
    line({ displayQuantity: 420, canonicalQuantity: 420, sourceLines: [source], ...extra });

  it.each([
    BEANS,
    "1 can (15 oz / 400 g) chickpeas, drained",
    "10 oz (280 g) can of mushroom pieces, drained",
    "2 (14.5-oz.) cans black beans, rinsed and drained",
    "1 (15½ oz) can chickpeas, drained and rinsed",
    "1 boks (400 g) kikerter, avrent",
    "1 boks svarte bønner på 0,4 kg, uten væsken",
  ])("vekten er på boksen, og væsken helles av: %s", (source) => {
    expect(lineWeightIncludesLiquid(can(source))).toBe(true);
    expect(needsEdibleWeightDecision(can(source), beans)).toBe(true);
    // Uten kjent andel er vekten ukjent, aldri nettovekten.
    expect(lineEdibleWeight(can(source), { edibleFraction: 1 })).toEqual({ basis: "gross" });
  });

  it.each([
    "2 cups (480 g) chickpeas, drained",
    "¼ cup (45 g) sliced black olives, drained",
    "1 can (14 oz) diced tomatoes with juice",
    "1 can (15 oz) black beans, undrained",
    "1 can (15 oz) black beans, not drained",
    "1 can (10 oz drained weight) mushrooms, drained",
    "400 g canned chickpeas, drained",
    "1 can chickpeas, drained",
  ])("målet gjelder maten, eller væsken er med i retten: %s", (source) => {
    expect(lineWeightIncludesLiquid(can(source))).toBe(false);
    expect(needsEdibleWeightDecision(can(source), beans)).toBe(false);
  });

  it("modellens eget notat avgjør ingenting", () => {
    expect(lineWeightIncludesLiquid(line({ note: "1 boks (420 g), uten væsken" }))).toBe(false);
  });

  it("avgjørelsen gir andelen, og prisen rettes ikke en gang til", () => {
    const decided = can(BEANS, { edibleWeight: { fraction: 0.61, productEan: "7035620045745" } });
    expect(lineEdibleWeight(decided, {})).toEqual({ basis: "gross", fraction: 0.61 });
    expect(needsEdibleWeightDecision(decided, beans)).toBe(false);
    expect(lineEdibleFraction(decided, {}, new Map())).toBeUndefined();
    expect(lineEdibleFraction(decided, { edibleFraction: 1 }, new Map())).toBe(1);
  });

  it("andelen har én kilde", () => {
    const both = { fraction: 0.6, foodId: "06.001", productEan: "7035620045745" };
    expect(LineEdibleWeight.safeParse(both).success).toBe(false);
  });

  it("saken navngir væsken, og løsningen overlever en ny kjøring", () => {
    const recipe = recipeOf([can(BEANS, { ingredientId: "ing-bønner" })]);
    const byId = new Map([["ing-bønner", beans as Ingredient]]);
    const [issue] = detectUncertainEdibleWeightReviewIssues("kandidat", recipe, byId, TS);
    expect(issue!.explanation).toContain("væsken i boksen");
    const weight = { fraction: 0.61, productEan: "7035620045745" };
    const plan = (structuredPayload: Record<string, unknown>) =>
      planReviewResolutions(
        recipe,
        [issue!],
        [
          ReviewResolution.parse({
            id: "res-1",
            issueId: issue!.id,
            action: "set_edible_weight",
            structuredPayload,
            createdAt: TS,
            updatedAt: TS,
          }),
        ],
        TS,
      );
    const payload = edibleWeightPayload(weight, recipe.ingredients[0]!);
    const [first, second] = [plan(payload), plan(payload)];
    expect(first.recipe.ingredients[0]!.edibleWeight).toEqual(weight);
    expect(second.recipe).toEqual(first.recipe);
    // En andel uten kilde godtas ikke.
    const { productEan: _ean, ...unsourced } = payload;
    expect(plan(unsourced).recipe.ingredients[0]!.edibleWeight).toBeUndefined();
  });
});

describe("lineNoteText (#910)", () => {
  const beans = { fraction: 0.61, productEan: "7035620045745" };

  it("ber leseren helle av væsken når vekten på linjen er med den", () => {
    const text = (note?: string) => lineNoteText(line({ note, edibleWeight: beans }));
    expect(text("1 boks, uten væsken")).toBe("1 boks, hell av væsken");
    expect(text("uten væske, skylt")).toBe("hell av væsken, skylt");
    expect(text("1 boks")).toBe("1 boks");
    expect(text()).toBeUndefined();
  });

  it("endrer ikke notatet når vekten alt er uten væske eller gjelder bein", () => {
    const note = "1 boks, uten væsken";
    expect(lineNoteText(line({ note }))).toBe(note);
    expect(lineNoteText(line({ note, edibleWeight: { fraction: 1 } }))).toBe(note);
    expect(lineNoteText(line({ note, edibleWeight: { fraction: 0.74, foodId: "03.332" } }))).toBe(
      note,
    );
  });
});
