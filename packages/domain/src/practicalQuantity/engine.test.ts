import { describe, expect, it } from "vitest";
import type { IngredientCategory } from "../ingredient";
import {
  eatenFactor,
  practicalQuantities,
  type PracticalLine,
  type PracticalQuantity,
} from "./engine";
import { lineQuantityRule, type IngredientQuantityRule, type RecipeQuantityRule } from "./rules";

const rule = (
  category: IngredientCategory,
  own: Partial<IngredientQuantityRule> = {},
  countedUnit?: string,
  recipe?: RecipeQuantityRule,
  ingredientId = "ing-a",
) =>
  lineQuantityRule(
    { ingredientId, category, countedUnit },
    { name: "a", basis: "judged", ...own },
    recipe,
  );

const text = (quantity: PracticalQuantity | null | undefined): string =>
  quantity
    ? `${quantity.quantityMin === undefined ? "" : `${quantity.quantityMin}–`}${quantity.quantity} ${quantity.countedUnit ?? quantity.unit}`
    : "";
/** Den valgte mengden for én linje alene. */
const chosen = (line: PracticalLine, scale: number) => practicalQuantities([line], scale)[0]!;
const amount = (line: PracticalLine, scale: number) => text(chosen(line, scale));

const grams = (quantity: number, own: Partial<IngredientQuantityRule> = {}): PracticalLine => ({
  displayQuantity: quantity,
  displayUnit: "g",
  isMetricInSource: true,
  rule: rule("korn", own),
});
const spoon = (
  quantity: number,
  unit: "ts" | "ss",
  own: Partial<IngredientQuantityRule> = { sensitivity: "high" },
): PracticalLine => ({
  displayQuantity: quantity,
  displayUnit: unit,
  rule: rule("krydder_urter", own),
});
const pieces = (
  quantity: number,
  own: Partial<IngredientQuantityRule> = {},
  countedUnit?: string,
): PracticalLine => ({
  displayQuantity: quantity,
  displayUnit: "stk",
  ...(countedUnit === undefined ? {} : { countedUnit }),
  rule: rule("grønnsak", own, countedUnit),
});

/** Auberginepannen til 4, med vekt og energi omtrent som i oppskriften. */
const EGGPLANT_PAN: Record<string, PracticalLine> = {
  olje: { ...spoon(1, "ss"), rule: rule("fett_olje"), mass: 14, energy: 124 },
  paprika: { ...pieces(1), gramPerPiece: 140, mass: 140, energy: 30 },
  hvitløk: { ...pieces(2, {}, "fedd"), gramPerCountedUnit: { fedd: 3 }, mass: 6, energy: 8 },
  aubergine: { ...pieces(1), gramPerPiece: 200, mass: 200, energy: 50 },
  sopp: {
    ...pieces(8, { weightFrom: { unit: "stk", count: 12 } }),
    displayQuantityMin: 6,
    gramPerPiece: 18,
    mass: 144,
    energy: 30,
  },
  tomater: {
    ...grams(400),
    liquid: "used",
    rule: rule("grønnsak", {
      leftover: "high",
      packs: [{ unit: "boks", netGrams: 400, basis: "judged" }],
    }),
    mass: 400,
    energy: 80,
  },
  kikerter: {
    ...grams(400),
    liquid: "drained",
    edibleFraction: 0.6,
    rule: rule("belgfrukt", {
      tolerance: { up: 0.2, down: 0.1 },
      leftover: "high",
      packs: [{ unit: "boks", netGrams: 380, drainedGrams: 228, basis: "judged" }],
    }),
    mass: 240,
    energy: 300,
  },
  estragon: spoon(0.5, "ts"),
  brokkoli: {
    ...grams(250),
    displayQuantityMin: 200,
    rule: rule("grønnsak"),
    mass: 250,
    energy: 90,
  },
  basilikum: { ...pieces(12, { sensitivity: "very_low" }, "blad"), displayQuantityMin: 8 },
  ris: { ...grams(220), mass: 220, energy: 770 },
};
const pan = (scale: number) => {
  const names = Object.keys(EGGPLANT_PAN);
  const quantities = practicalQuantities(Object.values(EGGPLANT_PAN), scale);
  return Object.fromEntries(names.map((name, index) => [name, text(quantities[index])]));
};

describe("auberginepannen ganget med 2,6 (eksemplene i bestillingen)", () => {
  it("gir mengdene en kokk ville skrevet", () => {
    expect(pan(2.6)).toMatchObject({
      olje: "2.5 ss",
      paprika: "3 stk",
      hvitløk: "5 fedd",
      aubergine: "3 stk",
      tomater: "3 boks",
      kikerter: "3 boks",
      estragon: "1.25 ts",
      brokkoli: "500–650 g",
      basilikum: "20–30 blad",
    });
    expect(pan(2.6).sopp).toMatch(/^300–3(?:50|75) g$/u);
  });

  it("viser kildens mengder ved oppskriftens eget porsjonstall", () => {
    expect(pan(1)).toMatchObject({ tomater: "400 g", sopp: "6–8 stk", brokkoli: "200–250 g" });
  });

  it("dobler rett frem når det går opp", () => {
    expect(pan(2)).toMatchObject({
      olje: "2 ss",
      paprika: "2 stk",
      hvitløk: "4 fedd",
      tomater: "2 boks",
      kikerter: "2 boks",
      estragon: "1 ts",
    });
  });
});

describe("vekt og volum", () => {
  it("bruker steg som passer størrelsen", () => {
    expect(amount(grams(149), 1.0001)).toBe("150 g");
    expect(amount(grams(151), 1.0001)).toBe("150 g");
    expect(amount(grams(100), 5.2)).toBe("500 g");
    expect(amount(grams(100), 0.26)).toBe("25 g");
    expect(amount(grams(1000), 2.45)).toBe("2500 g");
  });

  it("går finere bare når toleransen krever det", () => {
    // 262 g ± 2 % er 256,8–267,2 g, og 250 og 275 er utenfor.
    const precise = chosen(grams(100, { sensitivity: "very_high" }), 2.62);
    expect(precise.quantity).toBe(260);
    expect(chosen(grams(100), 2.62).quantity).toBe(250);
  });

  it("gjør omregnede kopper praktiske også ved oppskriftens eget porsjonstall", () => {
    const cup = { ...grams(237), displayUnit: "ml" as const };
    expect(amount({ ...cup, isMetricInSource: false }, 1)).toBe("250 ml");
    expect(amount(cup, 1)).toBe("237 ml");
  });

  it("holder på nøyaktig mengde når oppskriften ber om det", () => {
    const exact = rule("korn", {}, undefined, {
      title: "Brød",
      lines: { "ing-a": { exact: true, reason: "Heving" } },
    });
    expect(amount({ ...grams(100), rule: exact }, 1.37)).toBe("137 g");
  });

  it("bruker ulik toleranse opp og ned", () => {
    const upOnly = grams(100, { tolerance: { up: 0.2, down: 0 } });
    expect(chosen(upOnly, 2.6).factor).toBeGreaterThanOrEqual(1);
  });
});

describe("skjemål", () => {
  it("bytter mellom ts, ss og ml", () => {
    expect(amount(spoon(1, "ts"), 3)).toBe("1 ss");
    expect(amount(spoon(1, "ss"), 0.5)).toBe("1.5 ts");
    expect(amount(spoon(2, "ss", { sensitivity: "moderate" }), 4)).toBe("120 ml");
  });

  it("runder ikke mer enn en måleskje uansett gjør, men holder toleransen ellers", () => {
    // 0,375 ts ligger midt mellom ¼ og ½.
    expect(chosen(spoon(0.5, "ts"), 0.75).reason).toBe("spoon");
    // 1,3 ts ± 5 %: bare 1¼.
    expect(amount(spoon(0.5, "ts"), 2.6)).toBe("1.25 ts");
  });

  it("beholder presise mengder i vekt når tettheten er kjent", () => {
    const yeast: PracticalLine = {
      ...spoon(1, "ts", { sensitivity: "very_high" }),
      densityGramPerMl: 0.8,
    };
    // 1,4 ts er 7 ml og 5,6 g. Ingen skjemål er innenfor 2 %.
    expect(amount(yeast, 1.4)).toBe("7 ml");
  });
});

describe("stykker", () => {
  it("bruker hele stykker når resten ellers går til spille", () => {
    expect(amount(pieces(1), 2.6)).toBe("3 stk");
    expect(amount(pieces(1, { leftover: "high" }), 2.4)).toBe("2 stk");
  });

  it("lar en halv stå når resten alt har et bruk", () => {
    const [squash] = practicalQuantities([pieces(1)], 2.6, { leftoverIsUsed: new Set([0]) });
    expect(text(squash)).toBe("2.5 stk");
  });

  it("deler egg bare når retten krever det nøyaktig", () => {
    const egg = (quantity: number) => ({ ...pieces(quantity), rule: rule("egg") });
    expect(amount(egg(4), 1.2)).toBe("5 stk");
    expect(amount(egg(1), 0.25)).toBe("1 stk");
    expect(["1 stk", "2 stk"]).toContain(amount(egg(3), 0.5));
    const precise = { ...egg(1), rule: { ...egg(1).rule, precise: true as const } };
    expect(amount(precise, 0.5)).toBe("0.5 stk");
  });

  it("veier en liten del av et egg, men lar det være helt fra ⅔ og opp", () => {
    const egg = (quantity: number, recipe?: RecipeQuantityRule): PracticalLine => ({
      ...pieces(quantity),
      gramPerPiece: 57,
      rule: rule(
        "egg",
        { weightBelow: { unit: "stk", count: 0.66, form: "vispet" } },
        undefined,
        recipe,
      ),
    });
    // 57 g × ⅓ = 19 g, × ¼ = 14,25 g og × ½ = 28,5 g, til nærmeste 5.
    expect(amount(egg(1), 1 / 3)).toBe("20 g");
    expect(amount(egg(1), 1 / 4)).toBe("15 g");
    expect(amount(egg(1), 1 / 2)).toBe("30 g");
    expect(amount(egg(1), 2 / 3)).toBe("1 stk");
    expect(amount(egg(1), 1.5)).toBe("2 stk");
    // Det maten vendes i, er alltid hele egg, rundet opp.
    const coating: RecipeQuantityRule = {
      title: "Panert fisk",
      lines: { "ing-a": { wholeUp: true, reason: "Resten blir igjen i skålen." } },
    };
    expect(amount(egg(1, coating), 0.5)).toBe("1 stk");
    expect(amount(egg(1, coating), 2.5)).toBe("3 stk");
    expect(amount(egg(1, coating), 2)).toBe("2 stk");
    // Det brukes dobbelt så mye egg, men det spises ikke mer.
    const half = chosen(egg(1, coating), 0.5);
    expect(half.factor).toBe(2);
    expect(eatenFactor(egg(1, coating), half)).toBe(1);
    expect(eatenFactor(egg(1), chosen(egg(1), 1.5))).toBeCloseTo(4 / 3, 9);
  });

  it("runder til fem og ti bare for små ting", () => {
    const whole = { counts: [{ unit: "stk", divisible: "whole" as const }] };
    expect(amount({ ...pieces(4, whole), gramPerPiece: 60 }, 6)).toBe("24 stk");
    expect(amount({ ...pieces(16, whole), gramPerPiece: 19 }, 3)).toBe("48 stk");
    // 24 oliven på 4 g er 25, og 24 blad også.
    expect(amount({ ...pieces(12, whole), gramPerPiece: 4 }, 2)).toBe("25 stk");
    expect(amount(pieces(12, {}, "blad"), 2)).toBe("25 blad");
  });

  it("teller mange blader i femmere og tiere", () => {
    const leaves = pieces(1, { sensitivity: "very_low" }, "blad");
    expect(amount(leaves, 21)).toBe("20 blad");
    expect(amount(leaves, 43)).toBe("40 blad");
    expect(amount(leaves, 7)).toBe("7 blad");
  });

  it("går over til vekt fra det antallet ingrediensen sier, i begge ender av intervallet", () => {
    const mushrooms = EGGPLANT_PAN.sopp!;
    expect(chosen(mushrooms, 1.25).unit).toBe("stk");
    expect(chosen(mushrooms, 2)).toMatchObject({ unit: "g" });
    expect(chosen(mushrooms, 2).quantityMin).toBeLessThan(chosen(mushrooms, 2).quantity);
  });

  it("veier heller enn å åpne en brøkdel av en boks", () => {
    const beans: PracticalLine = {
      ...pieces(1, { sensitivity: "moderate" }, "boks"),
      canonicalGrams: 228,
    };
    expect(amount(beans, 0.4)).toBe("90 g");
    expect(amount(beans, 0.5)).toBe("0.5 boks");
  });

  it("bruker fedd når det trengs litt av et hvitløkhode", () => {
    const head: PracticalLine = {
      ...pieces(0.5),
      gramPerPiece: 45,
      gramPerCountedUnit: { fedd: 3 },
    };
    // En åttedel av hodet er 5,6 g, altså to fedd.
    expect(amount(head, 0.25)).toBe("2 fedd");
  });
});

describe("grønnsaker kilden måler i volum", () => {
  const STK = [{ unit: "stk", divisible: "half" as const }];
  const volume = (
    ml: number,
    own: Partial<IngredientQuantityRule> = {},
    line: Partial<PracticalLine> = {},
  ): PracticalLine => ({
    displayQuantity: ml,
    displayUnit: "ml",
    densityGramPerMl: 0.55,
    gramPerPiece: 285,
    rule: rule("grønnsak", { sensitivity: "low", counts: STK, ...own }),
    ...line,
  });

  it("viser antallet, også i begge ender av et intervall, uten å endre mengden i oppskriften", () => {
    // 711 ml × 0,55 = 391 g, og 391 ÷ 285 = 1,37. 474 ml er 261 g og 0,91 squash.
    const squash = volume(711, {}, { displayQuantityMin: 474 });
    expect(amount(squash, 1)).toBe("1–1.5 stk");
    expect(chosen(squash, 1).factor).toBe(1);
    // Til dobbelt så mange trengs 2,74 og 1,83. Tre er 9 % mer, og da følger næringen det.
    expect(amount(squash, 2)).toBe("2–3 stk");
    expect(chosen(squash, 2).factor).toBeCloseTo((3 * 285) / (2 * 711 * 0.55), 6);
  });

  it("beholder intervallet i volum når nedre verdi er for liten til å telles", () => {
    // 120 ml × 0,55 ÷ 160 er 0,41 løk, men 60 ml er bare 0,21.
    const onion = volume(120, {}, { displayQuantityMin: 60, gramPerPiece: 160 });
    expect(amount(onion, 1)).toBe("60–120 ml");
    expect(amount(onion, 2)).toBe("120–250 ml");
    // Til fire ganger så mange er det 0,83 og 1,65 løk, og begge endene kan telles.
    expect(amount(onion, 4)).toBe("0.75–1.5 stk");
  });

  it("gjør det samme når kilden oppgir milliliter selv", () => {
    expect(amount(volume(700, {}, { isMetricInSource: true }), 1)).toBe("1.5 stk");
  });

  it("blir i volum når antallet er for unøyaktig, for stort eller ukjent", () => {
    const metric = { isMetricInSource: true };
    // 150 g er 0,53 av en vare som bare brukes hel.
    const whole = { counts: [{ unit: "stk", divisible: "whole" as const }] };
    expect(amount(volume(273, whole, metric), 1)).toBe("273 ml");
    expect(amount(volume(700, { weightFrom: { unit: "stk", count: 1 } }, metric), 1)).toBe(
      "700 ml",
    );
    for (const missing of [{ densityGramPerMl: undefined }, { gramPerPiece: undefined }])
      expect(amount({ ...volume(700), ...missing } as PracticalLine, 1)).toBe("700 ml");
  });

  it("viser volumet når antallet er mer enn 20 % unna det, også med videre toleranse", () => {
    // Løk tåler 35 % for mye og 30 % for lite, men «¼ løk» er ikke 100 ml.
    const onion = (ml: number) =>
      volume(
        ml,
        {
          tolerance: { up: 0.35, down: 0.3 },
          counts: [{ unit: "stk", divisible: "quarter" }],
        },
        { gramPerPiece: 160, isMetricInSource: true },
      );
    // 98 ml er 0,34 løk, så ¼ er 26 % for lite. 118 ml er 0,41 løk, så ½ er 23 % for mye.
    expect(amount(onion(98), 1)).toBe("98 ml");
    expect(amount(onion(49), 2)).toBe("100 ml");
    expect(amount(onion(118), 1)).toBe("118 ml");
    // 360 ml er 1,24 løk, så én er 19 % for lite. 350 ml er 1,2 og 370 ml er 1,27 (21 % for lite).
    expect(amount(onion(360), 1)).toBe("1 stk");
    expect(amount(onion(370), 1)).not.toBe("1 stk");
    // Nedre ende av et intervall følger samme grense: 250 ml er 0,86 og 98 ml er 0,34 løk.
    expect(amount({ ...onion(250), displayQuantityMin: 98 }, 1)).toBe("98–250 ml");
  });

  it("lar skjemål, væske, små ting, bakst og linjer i gram være", () => {
    const metric = { isMetricInSource: true };
    expect(amount(volume(60, {}, { ...metric, gramPerPiece: 33 }), 1)).toBe("60 ml");
    expect(amount(volume(120, {}, { ...metric, gramPerPiece: 33, isLiquid: true }), 1)).toBe(
      "120 ml",
    );
    expect(amount(volume(120, {}, { ...metric, gramPerPiece: 4 }), 1)).toBe("120 ml");
    const cake = { title: "Kake", precision: true as const };
    const inCake = { ...metric, rule: rule("grønnsak", { counts: STK }, undefined, cake) };
    expect(amount(volume(700, {}, inCake), 1)).toBe("700 ml");
    expect(amount(volume(400, {}, { ...metric, displayUnit: "g" }), 1)).toBe("400 g");
  });
});

describe("saften av en frukt", () => {
  /** Saften av ½ lime til åtte. Én lime gir 44 ml. */
  const lime = (own: Partial<IngredientQuantityRule> = {}): PracticalLine => ({
    ...pieces(0.5),
    isLiquid: true,
    gramPerPiece: 44,
    densityGramPerMl: 1,
    rule: rule("krydder_urter", {
      tolerance: { up: 0.15, down: 0.25 },
      counts: [{ unit: "stk", divisible: "half" }],
      leftover: "low",
      ...own,
    }),
  });
  const forServings = (servings: number, line = lime()) => amount(line, servings / 8);

  it("vises i hele og delte frukter når de går opp, ellers i skje", () => {
    // 2,75, 5,5, 8,25, 13,75 og 16,5 ml.
    expect([1, 2, 3, 5, 6].map((servings) => forServings(servings))).toEqual([
      "0.5 ts",
      "1 ts",
      "1.5 ts",
      "2.5 ts",
      "1 ss",
    ]);
    expect([4, 8, 12, 16, 24].map((servings) => forServings(servings))).toEqual([
      "0.25 stk",
      "0.5 stk",
      "0.75 stk",
      "1 stk",
      "1.5 stk",
    ]);
  });

  it("veies aldri, heller ikke når det er mye", () => {
    for (let servings = 1; servings <= 80; servings += 1)
      expect(chosen(lime(), servings / 8).unit, `${servings}`).not.toBe("g");
  });

  it("beholder begge ender av et intervall", () => {
    // ½–1 lime er 22–44 ml. Til tre åttedeler så mange er det 8,25–16,5 ml.
    const range = { ...lime(), displayQuantity: 1, displayQuantityMin: 0.5 };
    expect(amount(range, 3 / 8)).toBe("0.5–1 ss");
  });

  it("telles når vi ikke vet hvor mye saft det er i én", () => {
    expect(forServings(4, { ...lime(), gramPerPiece: undefined } as PracticalLine)).toBe(
      "0.25 stk",
    );
  });
});

describe("pakninger", () => {
  const cans = (own: Partial<IngredientQuantityRule>): PracticalLine => ({
    ...grams(400),
    rule: rule("grønnsak", {
      leftover: "high",
      packs: [{ unit: "boks", netGrams: 400, basis: "judged" }],
      ...own,
    }),
  });

  it("bruker hele pakninger bare innenfor toleransen", () => {
    expect(amount(cans({}), 2.6)).toBe("3 boks");
    // 3 bokser er 15,4 % for mye.
    expect(chosen(cans({ sensitivity: "moderate" }), 2.6).unit).toBe("g");
  });

  it("sammenligner i avrent vekt når væsken helles av", () => {
    // 400 g × 2,6 × 60 % er 624 g. Tre bokser gir 684 g, 9,6 % mer.
    const { mass: _mass, energy: _energy, ...chickpeas } = EGGPLANT_PAN.kikerter!;
    expect(chosen(chickpeas, 2.6).factor).toBeCloseTo(684 / 624, 6);
  });
});

describe("pakninger med flere størrelser eller ukjent avrent vekt", () => {
  it("viser et intervall i mengden selv, ikke i hele pakninger", () => {
    const pack = (netGrams: number) => ({ unit: "boks", netGrams, basis: "judged" as const });
    const line: PracticalLine = {
      ...grams(500),
      displayQuantityMin: 400,
      rule: rule("grønnsak", { leftover: "high", packs: [pack(400), pack(800)] }),
    };
    expect(amount(line, 4)).toBe("1600–2000 g");
  });

  it("velger ikke pakning når vi ikke vet om væsken brukes", () => {
    // Mozzarella i lake: 225 g i pakken, men bare 125 g ost.
    const line: PracticalLine = {
      ...grams(240),
      rule: rule("meieri", {
        leftover: "high",
        packs: [{ unit: "pakke", netGrams: 225, drainedGrams: 125, basis: "judged" }],
      }),
    };
    expect(chosen(line, 2).unit).toBe("g");
    expect(chosen({ ...line, liquid: "used" }, 2)).toMatchObject({ countedUnit: "pakke" });
  });

  it("teller ikke bokser når vekten er uten væske og pakningen bare oppgir nettovekt", () => {
    const line: PracticalLine = {
      ...grams(200),
      liquid: "drained",
      rule: rule("belgfrukt", {
        leftover: "high",
        packs: [{ unit: "boks", netGrams: 400, basis: "judged" }],
      }),
    };
    expect(amount(line, 2)).toBe("400 g");
  });
});

describe("reserven når ingenting praktisk er nær nok", () => {
  it("velger det nærmeste målet, aldri null, og sier fra", () => {
    const lime = chosen({ ...pieces(0.5), rule: rule("frukt") }, 1 / 6);
    expect(lime.quantity).toBeGreaterThan(0);
    expect(lime.reason).toBe("outside_tolerance");
  });
});

describe("hele retten", () => {
  it("holder forholdet mellom mel og melk", () => {
    const recipe: RecipeQuantityRule = { title: "Vafler", keepRatio: [["ing-mel", "ing-melk"]] };
    const line = (quantity: number, id: string, unit: "g" | "ml"): PracticalLine => ({
      ...grams(quantity),
      displayUnit: unit,
      rule: rule("korn", {}, undefined, recipe, id),
    });
    for (const scale of [0.4, 0.7, 1.3, 1.7, 2.6]) {
      const [flour, milk] = practicalQuantities(
        [line(230, "ing-mel", "g"), line(310, "ing-melk", "ml")],
        scale,
      );
      expect(Math.abs(flour!.factor / milk!.factor - 1)).toBeLessThan(0.06);
    }
  });

  it("lar ikke alle linjene runde samme vei når det gir for mye mat", () => {
    const vegetable = (): PracticalLine => ({ ...pieces(1), mass: 200, energy: 50 });
    const quantities = practicalQuantities([vegetable(), vegetable(), vegetable()], 2.6);
    const deviation = quantities.reduce((sum, quantity) => sum + quantity!.factor - 1, 0) / 3;
    // Alle tre som 3 stk ville gitt 15 % mer.
    expect(Math.abs(deviation)).toBeLessThan(0.12);
  });

  it("lar den eneste væsken i retten bli én hel boks", () => {
    // Som karrigryten til 6: 1,2 bokser kokosmelk. Én boks er 17 % for lite, innenfor de 20 % varen tåler.
    const coconutMilk: PracticalLine = {
      ...pieces(1, { tolerance: { up: 0.25, down: 0.2 }, leftover: "high" }, "boks"),
      canonicalGrams: 380,
      mass: 380,
      isLiquid: true,
    };
    const others = [grams(500), grams(300)].map((line, index) => ({
      ...line,
      mass: index ? 300 : 500,
    }));
    const [can] = practicalQuantities([coconutMilk, ...others], 1.2);
    expect(can).toMatchObject({ countedUnit: "boks", quantity: 1 });
  });

  it("gir samme mengder uansett hvilken rekkefølge linjene står i", () => {
    const vegetable = (count: number, mass: number): PracticalLine => ({
      ...pieces(count),
      gramPerPiece: mass / count,
      mass,
    });
    const lines = [vegetable(1, 150), vegetable(2, 400), vegetable(3, 300)];
    for (const scale of [0.45, 0.85, 1.15, 1.3, 2.6]) {
      const reversed = practicalQuantities([...lines].reverse(), scale).reverse();
      expect(reversed).toEqual(practicalQuantities(lines, scale));
    }
  });
});

describe("egenskaper som alltid gjelder", () => {
  const LINES: PracticalLine[] = [
    ...Object.values(EGGPLANT_PAN),
    grams(3, { sensitivity: "high" }),
    grams(1700),
    spoon(0.25, "ts", { sensitivity: "very_high" }),
    pieces(3, {}, "skive"),
  ];
  const SCALES = Array.from({ length: 80 }, (_, index) => 0.1 + index * 0.137);

  it("gir positive mengder innenfor toleransen, eller sier fra", () => {
    for (const scale of SCALES) {
      practicalQuantities(LINES, scale).forEach((quantity, index) => {
        const { tolerance, precise } = LINES[index]!.rule;
        expect(quantity!.quantity).toBeGreaterThan(0);
        expect(quantity!.quantityMin ?? 0).toBeLessThanOrEqual(quantity!.quantity);
        if (quantity!.reason === "outside_tolerance") return;
        // ⅛ ts er mindre enn en måleskje klarer.
        const isSpoon = quantity!.unit === "ts" || quantity!.unit === "ss";
        const ml = quantity!.quantity * (quantity!.unit === "ts" ? 5 : 15);
        const slack = isSpoon && !precise ? 0.625 / (ml / quantity!.factor) : 0;
        expect(quantity!.factor).toBeLessThanOrEqual(1 + Math.max(tolerance.up, slack) + 1e-6);
        expect(quantity!.factor).toBeGreaterThanOrEqual(1 - Math.max(tolerance.down, slack) - 1e-6);
      });
    }
  });

  it("gir samme svar hver gang, uansett hva som ble regnet ut før", () => {
    const before = JSON.stringify(LINES);
    const first = SCALES.map((scale) => practicalQuantities(LINES, scale));
    const again = [...SCALES].reverse().map((scale) => practicalQuantities(LINES, scale));
    expect(again.reverse()).toEqual(first);
    expect(JSON.stringify(LINES)).toBe(before);
  });

  it("runder ikke systematisk opp eller ned", () => {
    const factors = SCALES.flatMap((scale) =>
      practicalQuantities(LINES, scale).map((quantity) => quantity!.factor),
    );
    const mean = factors.reduce((sum, factor) => sum + factor, 0) / factors.length;
    expect(Math.abs(mean - 1)).toBeLessThan(0.02);
  });

  it("rører ikke linjer uten mengde og beregningsanslag", () => {
    const [none, estimate] = practicalQuantities(
      [{ rule: rule("krydder_urter") }, { ...grams(29), isFixed: true }],
      2.6,
    );
    expect(none).toBeNull();
    expect(estimate).toMatchObject({ factor: 1, reason: "exact" });
  });
});

describe("mål kilden oppgir ved siden av vekten", () => {
  /** Som i bananbrødet: «½ ts (2,3 g)» natron. Vekten og tettheten gir et annet volum enn målet. */
  const soda = (densityGramPerMl?: number): PracticalLine => ({
    displayQuantity: 2.3,
    displayUnit: "g",
    practicalMeasure: { quantity: 0.5, unit: "ts" },
    ...(densityGramPerMl === undefined ? {} : { densityGramPerMl }),
    isMetricInSource: true,
    rule: rule("tørrvarer_bakevarer", { sensitivity: "very_high" }),
  });

  it("er utgangspunktet, også når tettheten er en annen eller ukjent", () => {
    for (const density of [1.2, 0.9, undefined]) {
      for (const [scale, expected] of [
        [0.5, "0.25 ts"],
        [1, "0.5 ts"],
        [2, "1 ts"],
        [3, "1.5 ts"],
      ] as const) {
        const line = chosen(soda(density), scale);
        expect(text(line)).toBe(expected);
        expect(line.factor).toBeCloseTo(1);
      }
    }
  });

  it("gir et rundt tall når målet er en omregnet kopp", () => {
    // ⅓ cup er 78,87 ml.
    const buttermilk: PracticalLine = {
      displayQuantity: 81,
      displayUnit: "g",
      practicalMeasure: { quantity: 236.6 / 3, unit: "ml" },
      isMetricInSource: true,
      rule: rule("meieri"),
    };
    expect(amount(buttermilk, 1)).toBe("80 ml");
    expect(amount(buttermilk, 2)).toBe("160 ml");
    expect(chosen(buttermilk, 1).factor).toBeCloseTo(80 / 78.87, 3);
  });
});

describe("det som er for lite til å måles", () => {
  it("blir aldri 0,2 ml, og drar ikke resten av blandingen med seg", () => {
    const recipe: RecipeQuantityRule = {
      title: "Bananbrød",
      precision: true,
      keepRatio: [["ing-mel", "ing-natron"]],
    };
    const flour = { ...grams(180), rule: rule("korn", {}, undefined, recipe, "ing-mel") };
    const soda: PracticalLine = {
      displayQuantity: 2.3,
      displayUnit: "g",
      practicalMeasure: { quantity: 0.5, unit: "ts" },
      rule: rule("tørrvarer_bakevarer", {}, undefined, recipe, "ing-natron"),
    };
    const [flourAmount, sodaAmount] = practicalQuantities([flour, soda], 1 / 12);
    expect(text(sodaAmount)).toBe("0.125 ts");
    expect(text(flourAmount)).toBe("15 g");
  });
});

describe("en klype av det som er sterkt", () => {
  // Kunnskaps eksempel: krydret tomatsuppe til 4 har ⅛ ts kajennepepper. En klype på 0,3 ml er 1/16 av 5 ml.
  const cayenne = (pinchMl?: number): PracticalLine => ({
    displayQuantity: 0.125,
    displayUnit: "ts",
    rule: rule("krydder_urter", { tolerance: { up: 0.15, down: 0.25 }, pinchMl }),
  });

  it("brukes under ⅛ ts, så retten ikke blir like sterk til én som til fire", () => {
    const at = (servings: number) => text(chosen(cayenne(0.3), servings / 4));
    expect(at(1)).toBe("1 klype");
    expect(at(2)).toBe("1 klype");
    expect(at(4)).toBe("0.125 ts");
    expect(at(8)).toBe("0.25 ts");
    // 0,125 ts × 5 ml ÷ 2 = 0,3125 ml. En klype er 0,3 ml, altså 0,96 av det.
    expect(chosen(cayenne(0.3), 0.5).factor).toBeCloseTo(0.96, 6);
  });

  it("rundes ned når to mål er like langt unna, for det kan ikke tas ut igjen", () => {
    // ½ ts × ¾ = ⅜ ts, midt mellom ¼ og ½.
    const half = (tolerance: { up: number; down: number }): PracticalLine => ({
      displayQuantity: 0.5,
      displayUnit: "ts",
      rule: rule("krydder_urter", { tolerance, pinchMl: 0.3 }),
    });
    expect(amount(half({ up: 0.15, down: 0.25 }), 0.75)).toBe("0.25 ts");
    expect(amount(half({ up: 0.25, down: 0.15 }), 0.75)).toBe("0.5 ts");
  });

  it("gir ikke hevemidler noe slingringsmonn", () => {
    // ⅓ ts bakepulver: ¼ ts er 25 % for lite. Toleransen på 15 % gjelder, så mengden telles som utenfor.
    const powder = (strictSpoon?: true): PracticalLine => ({
      displayQuantity: 1,
      displayUnit: "ts",
      rule: rule("tørrvarer_bakevarer", { tolerance: { up: 0.15, down: 0.15 }, strictSpoon }),
    });
    expect(chosen(powder(), 1 / 3).reason).toBe("spoon");
    expect(chosen(powder(true), 1 / 3).reason).toBe("outside_tolerance");
  });

  it("finnes ikke uten et mål på klypen, og ikke i et intervall", () => {
    expect(text(chosen(cayenne(), 0.5))).toBe("0.125 ts");
    const range = chosen({ ...cayenne(0.3), displayQuantityMin: 0.0625 }, 0.5);
    expect(range.unit).toBe("ts");
  });
});

describe("like mengder i kilden", () => {
  it("forblir like når hele retten justeres", () => {
    // Frikadeller av 250 g kalv og 250 g svin. Uten samlet justering ble det 325 og 300 g til fem.
    const meat = { ...grams(250), mass: 250, energy: 400 };
    const rest = { ...grams(90), mass: 90, energy: 300 };
    for (let servings = 1; servings <= 12; servings += 1) {
      const [veal, pork] = practicalQuantities([meat, meat, rest], servings / 4);
      expect(veal!.quantity).toBe(pork!.quantity);
    }
  });
});
