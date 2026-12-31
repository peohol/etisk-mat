import { quantityText } from "@etisk-mat/domain";
import { describe, expect, it } from "vitest";
import { fmtQty } from "./format-quantity";
import {
  buildLineUnitCycle,
  lineComplementaryAside,
  nextLineUnit,
  selectedLineOption,
  type CycleLine,
} from "./recipe-line-units";

/** Kortform: enhetene i vekslesekvensen, i rekkefølge. */
const units = (line: CycleLine, scale = 1) => buildLineUnitCycle(line, scale).map((o) => o.unit);

describe("buildLineUnitCycle", () => {
  it("uspesifisert mengde ⇒ tom liste (ingen veksling)", () => {
    expect(buildLineUnitCycle({ displayUnit: "g" }, 1)).toEqual([]);
    expect(buildLineUnitCycle({ displayQuantity: 100 }, 1)).toEqual([]);
  });

  it("masse (g) uten tetthet ⇒ bare g", () => {
    expect(units({ displayUnit: "g", displayQuantity: 200 })).toEqual(["g"]);
  });

  it("masse (g) med tetthet ⇒ g + ml (stort volum, ingen ts/ss)", () => {
    // 200 g, tetthet 0,5 ⇒ 400 ml (≥ 60 ml ⇒ ikke ts/ss).
    const opts = buildLineUnitCycle(
      { displayUnit: "g", displayQuantity: 200, densityGramPerMl: 0.5 },
      1,
    );
    expect(opts.map((o) => o.unit)).toEqual(["g", "ml"]);
    expect(opts[0]).toMatchObject({ unit: "g", quantity: 200, derived: false, kind: "mass" });
    expect(opts[1]).toMatchObject({ unit: "ml", quantity: 400, derived: true, kind: "volume" });
  });

  it("masse (g) med tetthet, lite volum ⇒ g + ml + ts + ss", () => {
    // 30 g, tetthet 1 ⇒ 30 ml (< 60 ml ⇒ ts/ss tilbys).
    expect(units({ displayUnit: "g", displayQuantity: 30, densityGramPerMl: 1 })).toEqual([
      "g",
      "ml",
      "ts",
      "ss",
    ]);
  });

  it("masse (g) med standardvekt ⇒ g + stk", () => {
    const opts = buildLineUnitCycle(
      { displayUnit: "g", displayQuantity: 100, gramPerPiece: 50 },
      1,
    );
    expect(opts.map((o) => o.unit)).toEqual(["g", "stk"]);
    expect(opts[1]).toMatchObject({ unit: "stk", quantity: 2, derived: true });
  });

  it("volum (ml) med tetthet ⇒ ml + g (stort volum)", () => {
    const opts = buildLineUnitCycle(
      { displayUnit: "ml", displayQuantity: 200, densityGramPerMl: 0.9 },
      1,
    );
    expect(opts.map((o) => o.unit)).toEqual(["ml", "g"]);
    expect(opts[1]).toMatchObject({ unit: "g", quantity: 180, derived: true });
  });

  it("volum oppgitt som ts (lite) ⇒ ts først, så ml/ss (+ g ved tetthet)", () => {
    // 2 ts = 10 ml; oppgitt enhet ts skal stå først (standardvisning = kilden).
    expect(units({ displayUnit: "ts", displayQuantity: 2 })).toEqual(["ts", "ml", "ss"]);
    expect(units({ displayUnit: "ts", displayQuantity: 2, densityGramPerMl: 1 })).toEqual([
      "ts",
      "ml",
      "ss",
      "g",
    ]);
  });

  it("60 ml-regelen: ss-linje skalert ≥ 60 ml faller til ml (ikke «4 ss»)", () => {
    // 1 ss = 15 ml; × 4 = 60 ml ⇒ ikke lite ⇒ ts/ss utgår, og oppgitt ss er ikke lenger gyldig.
    expect(units({ displayUnit: "ss", displayQuantity: 1 }, 4)).toEqual(["ml"]);
    // Under terskelen beholdes ss (oppgitt) først.
    expect(units({ displayUnit: "ss", displayQuantity: 1 }, 3)).toEqual(["ss", "ml", "ts"]);
  });

  it("lar kildens «4 ss» stå til mengden skaleres opp", () => {
    const dill: CycleLine = { displayUnit: "ss", displayQuantity: 4 };
    expect(units(dill, 1)).toEqual(["ss", "ml"]);
    expect(buildLineUnitCycle(dill, 1)[0]?.quantity).toBe(4);
    expect(units(dill, 0.5)).toEqual(["ss", "ml", "ts"]);
    expect(units(dill, 2)).toEqual(["ml"]);
  });

  it("merker kildens eget metriske mål, ikke det som er regnet om fra det", () => {
    const water: CycleLine = {
      displayUnit: "ml",
      displayQuantity: 575,
      densityGramPerMl: 1,
      isMetricInSource: true,
    };
    expect(buildLineUnitCycle(water, 2).map(({ unit, isExact }) => [unit, isExact])).toEqual([
      ["ml", true],
      ["g", undefined],
    ]);
  });

  it("intervall: begge ender skaleres med porsjonene og følger med i alle enheter (#616)", () => {
    // 2–3 skiver à 40 g = 80–120 g. Dobbel porsjon: 4–6 skiver, 160–240 g.
    const bread: CycleLine = {
      displayUnit: "stk",
      displayQuantity: 3,
      displayQuantityMin: 2,
      countedUnit: "skive",
      gramPerCountedUnit: { skive: 40 },
    };
    const shown = (scale: number) =>
      buildLineUnitCycle(bread, scale).map(
        (o) => `${quantityText(o.quantity, o.quantityMin, fmtQty)} ${o.label}`,
      );
    expect(shown(1)).toEqual(["2–3 skiver", "80–120 g"]);
    expect(shown(2)).toEqual(["4–6 skiver", "160–240 g"]);
    expect(lineComplementaryAside(buildLineUnitCycle(bread, 1), "stk:skive")).toEqual({
      value: 120,
      minimum: 80,
      unit: "g",
    });
  });

  it("stk uten kjent masse ⇒ bare den oppgitte tellingen", () => {
    expect(units({ displayUnit: "stk", displayQuantity: 3 })).toEqual(["stk"]);
    // Telt delenhet uten eksplisitt masse: hel-vare-vekt brukes IKKE (ADR 0099).
    expect(
      units({ displayUnit: "stk", displayQuantity: 2, countedUnit: "fedd", gramPerPiece: 45 }),
    ).toEqual(["stk"]);
  });

  it("stk med standardvekt (helt stykk) ⇒ stk + g (+ ml ved tetthet)", () => {
    const opts = buildLineUnitCycle(
      { displayUnit: "stk", displayQuantity: 2, gramPerPiece: 160 },
      1,
    );
    expect(opts.map((o) => o.unit)).toEqual(["stk", "g"]);
    expect(opts[0]).toMatchObject({ unit: "stk", label: "stk", quantity: 2 });
    expect(opts[1]).toMatchObject({ unit: "g", quantity: 320 });
  });

  it("telt delenhet med egen masse ⇒ beholder «fedd»-etiketten, legger til g", () => {
    const opts = buildLineUnitCycle(
      {
        displayUnit: "stk",
        displayQuantity: 2,
        countedUnit: "fedd",
        canonicalGrams: 6,
        gramPerPiece: 45,
      },
      1,
    );
    // Ingen konkurrerende stk fra hel-vare-vekten – kun den oppgitte delenheten + linjens egen masse.
    expect(opts.map((o) => o.unit)).toEqual(["stk", "g"]);
    expect(opts[0]).toMatchObject({ unit: "stk", label: "fedd", quantity: 2 });
    expect(opts[1]).toMatchObject({ unit: "g", quantity: 6 });
  });

  it("telt delenhet med kildebelagt standardvekt (gramPerCountedUnit) ⇒ «fedd» + g, aldri hel-vare-vekt (ADR 0123)", () => {
    // «2 fedd» hvitløk, 3 g/fedd (kildebelagt) ⇒ 6 g. Hel-vare-vekten (45 g) brukes ALDRI for delenheten.
    const opts = buildLineUnitCycle(
      {
        displayUnit: "stk",
        displayQuantity: 2,
        countedUnit: "fedd",
        gramPerCountedUnit: { fedd: 3 },
        gramPerPiece: 45,
      },
      1,
    );
    expect(opts.map((o) => o.unit)).toEqual(["stk", "g"]);
    expect(opts[0]).toMatchObject({ unit: "stk", label: "fedd", quantity: 2 });
    expect(opts[1]).toMatchObject({ unit: "g", quantity: 6 }); // 2 × 3, ikke 2 × 45
  });

  it("telt delenhet uten matchende standardvekt ⇒ bare den oppgitte tellingen", () => {
    // countedUnit «skive» finnes ikke i gramPerCountedUnit ⇒ ingen g-visning.
    expect(
      units({
        displayUnit: "stk",
        displayQuantity: 2,
        countedUnit: "skive",
        gramPerCountedUnit: { fedd: 3 },
      }),
    ).toEqual(["stk"]);
  });

  it("telt delenhet med standardvekt: mengdene følger porsjonene", () => {
    const opts = buildLineUnitCycle(
      {
        displayUnit: "stk",
        displayQuantity: 2,
        countedUnit: "fedd",
        gramPerCountedUnit: { fedd: 3 },
      },
      3,
    );
    expect(opts[0]).toMatchObject({ unit: "stk", label: "fedd", quantity: 6 }); // 2 × 3 porsjoner
    expect(opts.find((o) => o.unit === "g")?.quantity).toBe(18); // 6 fedd × 3 g
  });

  it("stk med kanonisk VOLUM (ml) → masse via ml × tetthet, IKKE hel-vare-vekt (Codex P2)", () => {
    // stk-linje med kanonisk volum 50 ml + tetthet 0,9 ⇒ masse 45 g (= skåringens mass.ts), selv om
    // ingrediensen også har en urelatert hel-vare-vekt (gramPerPiece 200) som IKKE skal brukes.
    const opts = buildLineUnitCycle(
      {
        displayUnit: "stk",
        displayQuantity: 1,
        canonicalMl: 50,
        densityGramPerMl: 0.9,
        gramPerPiece: 200,
      },
      1,
    );
    expect(opts.map((o) => o.unit)).toEqual(["stk", "ml", "ts", "ss", "g"]);
    expect(opts.find((o) => o.unit === "g")?.quantity).toBeCloseTo(45, 6); // 50 × 0,9, ikke 200
    expect(opts.find((o) => o.unit === "ml")?.quantity).toBe(50);
    // Det komplementære hintet for et stk → samme masse (45 g), ikke hel-vare-vekten.
    expect(lineComplementaryAside(opts, "stk")).toEqual({ value: 45, unit: "g" });
  });

  it("stk med kanonisk volum men uten tetthet → bare stk + ml (ingen feilaktig g fra gramPerPiece)", () => {
    const opts = buildLineUnitCycle(
      { displayUnit: "stk", displayQuantity: 2, canonicalMl: 100, gramPerPiece: 200 },
      1,
    );
    expect(opts.map((o) => o.unit)).toEqual(["stk", "ml"]); // 100 ml ≥ 60 ⇒ ingen ts/ss; ingen tetthet ⇒ ingen g
    expect(lineComplementaryAside(opts, "stk")).toBeNull();
  });

  it("masse-skrevet linje med delenhet-standardvekt ⇒ g + «fedd» (ADR 0123 oppfølging)", () => {
    // «6 g» hvitløk der ingrediensen har 3 g/fedd ⇒ delenhet-alternativet «fedd» tilbys nå også for en
    // linje SKREVET i gram (ikke bare stk-skrevne linjer). 6 g / 3 = 2 fedd.
    const opts = buildLineUnitCycle(
      { displayUnit: "g", displayQuantity: 6, gramPerCountedUnit: { fedd: 3 } },
      1,
    );
    expect(opts.map((o) => o.unit)).toEqual(["g", "stk"]);
    expect(opts.map((o) => o.label)).toEqual(["g", "fedd"]);
    expect(opts[1]).toMatchObject({
      unit: "stk",
      key: "stk:fedd",
      countedUnit: "fedd",
      quantity: 2,
      kind: "count",
    });
  });

  it("masse-skrevet linje med BÅDE hel-vare-vekt og delenhet-vekt ⇒ to skilte stk-alternativer", () => {
    // 90 g hvitløk: hel vare 45 g ⇒ «2 stk», delenhet 3 g/fedd ⇒ «30 fedd». De to strukturelt-`stk`-
    // visningene skilles på nøkkelen («stk» vs. «stk:fedd»), så vekslingen ikke kollapser dem (Codex P2).
    const opts = buildLineUnitCycle(
      { displayUnit: "g", displayQuantity: 90, gramPerPiece: 45, gramPerCountedUnit: { fedd: 3 } },
      1,
    );
    expect(opts.map((o) => o.key)).toEqual(["g", "stk", "stk:fedd"]);
    expect(opts.map((o) => o.label)).toEqual(["g", "stk", "fedd"]);
    expect(opts.find((o) => o.key === "stk")).toMatchObject({ label: "stk", quantity: 2 });
    expect(opts.find((o) => o.key === "stk:fedd")).toMatchObject({ label: "fedd", quantity: 30 });
  });

  it("skalering: mengdene følger porsjonene", () => {
    const opts = buildLineUnitCycle(
      { displayUnit: "g", displayQuantity: 100, densityGramPerMl: 1 },
      2,
    );
    expect(opts[0]?.quantity).toBe(200);
    expect(opts.find((o) => o.unit === "ml")?.quantity).toBe(200);
  });
});

describe("nextLineUnit / selectedLineOption", () => {
  it("nextLineUnit går sirkulært gjennom sekvensen", () => {
    const opts = buildLineUnitCycle(
      { displayUnit: "g", displayQuantity: 30, densityGramPerMl: 1 },
      1,
    ); // g, ml, ts, ss
    expect(nextLineUnit(opts, "g")).toBe("ml");
    expect(nextLineUnit(opts, "ss")).toBe("g"); // wrap
    expect(nextLineUnit(opts, "ml")).toBe("ts");
  });

  it("selectedLineOption faller til første når valget ikke lenger er gyldig", () => {
    const opts = buildLineUnitCycle(
      { displayUnit: "ml", displayQuantity: 200, densityGramPerMl: 0.9 },
      1,
    ); // ml, g
    expect(selectedLineOption(opts, "ts")?.unit).toBe("ml"); // ts utgår for stort volum
    expect(selectedLineOption(opts, "g")?.unit).toBe("g");
    expect(selectedLineOption([], "g")).toBeNull();
  });

  it("nøkler på (enhet + delenhet): de to stk-alternativene skiller seg i syklusen", () => {
    const opts = buildLineUnitCycle(
      { displayUnit: "g", displayQuantity: 90, gramPerPiece: 45, gramPerCountedUnit: { fedd: 3 } },
      1,
    ); // g, stk, stk:fedd
    expect(nextLineUnit(opts, "g")).toBe("stk");
    expect(nextLineUnit(opts, "stk")).toBe("stk:fedd"); // ikke tilbake til g
    expect(nextLineUnit(opts, "stk:fedd")).toBe("g"); // wrap
    expect(selectedLineOption(opts, "stk")?.label).toBe("stk");
    expect(selectedLineOption(opts, "stk:fedd")?.label).toBe("fedd");
  });
});

describe("lineComplementaryAside (masse↔volum-hint relativt til vist enhet)", () => {
  it("masse (g) med tetthet → volum i ml (skalert)", () => {
    const opts = buildLineUnitCycle(
      { displayUnit: "g", displayQuantity: 90, densityGramPerMl: 1.5 },
      1,
    );
    expect(lineComplementaryAside(opts, "g")).toEqual({ value: 60, unit: "ml" });
    const opts2 = buildLineUnitCycle(
      { displayUnit: "g", displayQuantity: 90, densityGramPerMl: 1.5 },
      2,
    );
    expect(lineComplementaryAside(opts2, "g")?.value).toBe(120);
  });

  it("volum (ml/ss) med tetthet → masse i gram", () => {
    const opts = buildLineUnitCycle(
      { displayUnit: "ml", displayQuantity: 200, densityGramPerMl: 0.9 },
      1,
    );
    expect(lineComplementaryAside(opts, "ml")).toEqual({ value: 180, unit: "g" });
    const ss = buildLineUnitCycle(
      { displayUnit: "ss", displayQuantity: 2, densityGramPerMl: 1 },
      1,
    ); // 30 ml
    expect(lineComplementaryAside(ss, "ss")).toEqual({ value: 30, unit: "g" });
  });

  it("hintet flipper når brukeren veksler enhet", () => {
    const opts = buildLineUnitCycle(
      { displayUnit: "g", displayQuantity: 90, densityGramPerMl: 1.5 },
      1,
    ); // g, ml, ts, ss
    expect(lineComplementaryAside(opts, "g")).toEqual({ value: 60, unit: "ml" }); // vist g → komplement ml
    expect(lineComplementaryAside(opts, "ml")).toEqual({ value: 90, unit: "g" }); // vist ml → komplement g
  });

  it("telt stykk (stk) → gram", () => {
    const opts = buildLineUnitCycle(
      { displayUnit: "stk", displayQuantity: 2, gramPerPiece: 160 },
      1,
    );
    expect(lineComplementaryAside(opts, "stk")).toEqual({ value: 320, unit: "g" });
  });

  it("uten tetthet (eller ugyldig) → intet hint for masse/volum-linjer", () => {
    expect(
      lineComplementaryAside(
        buildLineUnitCycle({ displayUnit: "g", displayQuantity: 100 }, 1),
        "g",
      ),
    ).toBeNull();
    expect(
      lineComplementaryAside(
        buildLineUnitCycle({ displayUnit: "ml", displayQuantity: 50, densityGramPerMl: 0 }, 1),
        "ml",
      ),
    ).toBeNull();
  });
});
