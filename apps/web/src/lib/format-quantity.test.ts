import { describe, expect, it } from "vitest";
import {
  countedWeightText,
  amountText,
  estimateText,
  roundDisplayQuantity,
  APPROXIMATE_NUTRITION_DISCLAIMER,
  fmtQty,
  formatEnvironmentValue,
  formatNutritionValue,
  purchaseText,
  shoppingWeightText,
  roundToSignificantDigits,
} from "./format-quantity";

describe("roundToSignificantDigits", () => {
  it("runder til 2 gjeldende siffer (standard)", () => {
    expect(roundToSignificantDigits(166.6)).toBe(170);
    expect(roundToSignificantDigits(12.4)).toBe(12);
    expect(roundToSignificantDigits(225)).toBe(230);
    expect(roundToSignificantDigits(1234)).toBe(1200);
    expect(roundToSignificantDigits(9.33)).toBe(9.3);
    expect(roundToSignificantDigits(0.0456)).toBe(0.046);
  });

  it("lar tall som allerede har ≤2 siffer stå urørt", () => {
    expect(roundToSignificantDigits(47)).toBe(47);
    expect(roundToSignificantDigits(2.5)).toBe(2.5);
    expect(roundToSignificantDigits(200)).toBe(200);
  });

  it("gir ikke flyttalls-støy", () => {
    expect(roundToSignificantDigits(1550)).toBe(1600);
    expect(Number.isInteger(roundToSignificantDigits(1550))).toBe(true);
  });

  it("runder «halvveis»-tilfeller oppover trass i binær representasjon (9,95 → 10)", () => {
    // 9.95 lagres binært som 9.9499…; en naiv toPrecision/Math.round ville gitt 9,9.
    expect(roundToSignificantDigits(9.95)).toBe(10);
    expect(roundToSignificantDigits(0.0995)).toBe(0.1);
    expect(roundToSignificantDigits(19.95)).toBe(20);
  });

  it("håndterer 0 og ikke-endelige tall uten å kaste/gi NaN", () => {
    expect(roundToSignificantDigits(0)).toBe(0);
    expect(roundToSignificantDigits(Number.NaN)).toBeNaN();
    expect(roundToSignificantDigits(Number.POSITIVE_INFINITY)).toBe(Number.POSITIVE_INFINITY);
  });

  it("støtter annet antall siffer", () => {
    expect(roundToSignificantDigits(1234, 3)).toBe(1230);
    expect(roundToSignificantDigits(1234, 1)).toBe(1000);
  });
});

describe("mengden på ingredienslinjen", () => {
  const shown = (quantity: number, unit: "g" | "ml" | "ts" | "ss" | "stk", isExact?: true) =>
    amountText({ quantity, unit, label: unit, ...(isExact ? { isExact } : {}) });

  it("viser skjeer og stykker som brøker", () => {
    expect([0.125, 0.25, 0.5, 0.75, 1.5].map((quantity) => shown(quantity, "ts"))).toEqual([
      "⅛ ts",
      "¼ ts",
      "½ ts",
      "¾ ts",
      "1½ ts",
    ]);
    expect(shown(2 / 3, "stk")).toBe("⅔ stk");
    expect(shown(1.1, "ss")).toBe("1,1 ss");
    expect(shown(2, "ss")).toBe("2 ss");
    expect(shown(0.5, "g")).toBe("0,5 g");
  });

  it("beholder kildens egne metriske mål, men runder av omregnede", () => {
    expect([shown(575, "ml", true), shown(1350, "g", true), shown(125, "ml", true)]).toEqual([
      "575 ml",
      "1350 g",
      "125 ml",
    ]);
    // 575 ml til halvannen gang så mange er 862,5.
    expect(shown(862.5, "ml", true)).toBe("865 ml");
    expect([shown(237, "ml"), shown(1420, "ml"), shown(681, "g")]).toEqual([
      "240 ml",
      "1400 ml",
      "680 g",
    ]);
  });
});

describe("fmtQty", () => {
  it("bruker norsk desimalkomma", () => {
    expect(fmtQty(9.33)).toBe("9,3");
    expect(fmtQty(0.0456)).toBe("0,046");
  });

  it("viser heltall uten desimaler", () => {
    expect(fmtQty(166.6)).toBe("170");
    expect(fmtQty(200)).toBe("200");
  });
});

describe("formatNutritionValue (ADR 0059)", () => {
  it("markerer omtrentlige tall med tilde og 2 gjeldende siffer (repo-eiers eksempler)", () => {
    expect(formatNutritionValue(284.3, "kcal")).toBe("~ 280 kcal");
    expect(formatNutritionValue(3.49, "g")).toBe("~ 3,5 g");
  });

  it("utelater tilde når tallet er eksakt", () => {
    expect(formatNutritionValue(284.3, "kcal", false)).toBe("280 kcal");
  });

  it("har et forbehold om grovt estimat", () => {
    expect(APPROXIMATE_NUTRITION_DISCLAIMER).toContain("uspesifisert mengde");
    expect(APPROXIMATE_NUTRITION_DISCLAIMER).toContain("grovt estimert");
  });
});

describe("formatEnvironmentValue", () => {
  // Fasit regnet for hånd: to gjeldende siffer, norsk desimalkomma og tusenskille (hardt mellomrom).
  it("viser klimaavtrykk med to gjeldende siffer, ikke faste desimaler", () => {
    expect(formatEnvironmentValue("kg_co2e", 0.374)).toBe("0,37 kg CO₂e");
    expect(formatEnvironmentValue("kg_co2e", 12.345)).toBe("12 kg CO₂e");
    expect(formatEnvironmentValue("kg_co2e", 1.25)).toBe("1,3 kg CO₂e");
  });

  it("runder store vannmengder og arealer til to gjeldende siffer", () => {
    expect(formatEnvironmentValue("l_water", 1234)).toBe("1\u00a0200 l");
    expect(formatEnvironmentValue("l_water", 87.6)).toBe("88 l");
    expect(formatEnvironmentValue("m2_land", 0.0456)).toBe("0,046 m²");
  });
});

describe("mengder man kan måle opp", () => {
  it("runder små volum til nærmeste 5 ml og resten til to gjeldende siffer", () => {
    // ⅓, ¾ og 1 amerikansk kopp er 79, 178 og 237 ml.
    expect([79, 178, 237, 5].map((ml) => roundDisplayQuantity(ml, { unit: "ml" }))).toEqual([
      80, 180, 240, 5,
    ]);
    expect(roundDisplayQuantity(81, { unit: "g" })).toBe(81);
  });

  it("skriver «1 løk», ikke «1 stk løk»", () => {
    expect(amountText({ quantity: 1, unit: "stk", label: "stk" })).toBe("1");
    expect(amountText({ quantity: 3, quantityMin: 2, unit: "stk", label: "stk" })).toBe("2–3 stk");
    expect(amountText({ quantity: 1, unit: "stk", label: "fedd" })).toBe("1 fedd");
  });

  it("sier hva tallene er regnet med bare når mengden er et anslag", () => {
    const line = { displayQuantity: 110, displayUnit: "g" } as const;
    expect(estimateText(line, 2)).toBeNull();
    expect(estimateText({ ...line, estimateBasis: "" }, 2)).toBe("regnet med ca. 220 g");
    expect(estimateText({ ...line, estimateBasis: "én vanlig porsjon per person" }, 1)).toBe(
      "regnet med ca. 110 g, én vanlig porsjon per person",
    );
  });
});

describe("purchaseText", () => {
  const pack = (unit: string, netGrams: number) => ({ unit, netGrams, basis: "judged" as const });

  it("viser antall pakninger, og behovet når en god del blir til overs", () => {
    const boxes = [{ count: 3, pack: pack("boks", 400) }];
    expect(purchaseText({ units: boxes, ratio: 1.02 }, 1180)).toBe("3 bokser à 400 g");
    // Behovet følger vekten på boksen, også når linjen er oppgitt uten væske: 1200 / 1,2 = 1000 g.
    expect(purchaseText({ units: boxes, ratio: 1.2 }, 600)).toBe(
      "3 bokser à 400 g (du trenger 1000 g)",
    );
    const mixed = [...boxes, { count: 1, pack: pack("boks", 200) }];
    expect(purchaseText({ units: mixed, ratio: 1 }, 1400)).toBe(
      "3 bokser à 400 g og 1 boks à 200 g",
    );
  });

  it("sier hvor mye man trenger uten væske, og beholder en rund vekt fra oppskriften", () => {
    // 600 g mais med 63 % mais er 378 g. Norske bokser har mindre lake, så «600 g» ville vært misvisende.
    const corn = { units: [{ count: 2, pack: pack("boks", 340) }], ratio: 1.51 };
    expect(purchaseText({ ...corn, isDrained: true }, 378)).toBe(
      "2 bokser à 340 g (du trenger 380 g uten væske)",
    );
    const pasta = { units: [{ count: 1, pack: pack("pakke", 500) }], ratio: 500 / 425 };
    expect(purchaseText(pasta, 425)).toBe("1 pakke à 500 g (du trenger 425 g)");
    expect(shoppingWeightText(187)).toBe("190");
  });

  it("viser hele stykker med omtrentlig vekt når den er kjent", () => {
    expect(purchaseText({ units: [{ count: 3 }], ratio: 1.5 }, 300)).toBe("3 stk (ca. 450 g)");
    expect(purchaseText({ units: [{ count: 3 }], ratio: 1.5 })).toBe("3 stk");
  });
});

describe("countedWeightText", () => {
  it("sier hva tallene er regnet av når det er noe annet enn mengden på linjen", () => {
    expect(countedWeightText({ dryGrams: 110 }, 2)).toBe("ca. 220 g tørr");
    expect(countedWeightText({ pouredOff: true }, 2)).toBe("helles av og er ikke regnet med");
    expect(countedWeightText({}, 2)).toBeNull();
  });
});
