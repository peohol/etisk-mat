import { describe, expect, it } from "vitest";
import {
  displayToCanonical,
  displayUnitOptions,
  ML_PER_SS,
  ML_PER_TS,
  SMALL_VOLUME_ML_THRESHOLD,
} from "./units";

describe("displayToCanonical", () => {
  it("beholder gram som gram", () => {
    expect(displayToCanonical(100, "g")).toEqual({ quantity: 100, unit: "g" });
  });

  it("beholder ml som ml", () => {
    expect(displayToCanonical(50, "ml")).toEqual({ quantity: 50, unit: "ml" });
  });

  it("regner teskje om til ml (× 5)", () => {
    expect(displayToCanonical(2, "ts")).toEqual({ quantity: 2 * ML_PER_TS, unit: "ml" });
  });

  it("regner spiseskje om til ml (× 15)", () => {
    expect(displayToCanonical(3, "ss")).toEqual({ quantity: 3 * ML_PER_SS, unit: "ml" });
  });
});

describe("displayToCanonical – stk", () => {
  it("regner stk om til gram med standardvekt (gramPerPiece)", () => {
    expect(displayToCanonical(2, "stk", { gramPerPiece: 60 })).toEqual({ quantity: 120, unit: "g" });
  });

  it("kaster når stk mangler standardvekt", () => {
    expect(() => displayToCanonical(2, "stk")).toThrow();
  });
});

describe("displayUnitOptions", () => {
  const units = (canonical: Parameters<typeof displayUnitOptions>[0], facts?: Parameters<typeof displayUnitOptions>[1]) =>
    displayUnitOptions(canonical, facts).map((o) => o.unit);

  it("masse uten ingrediensdata viser kun gram (hovedvisning)", () => {
    const options = displayUnitOptions({ quantity: 100, unit: "g" });
    expect(options).toEqual([{ unit: "g", quantity: 100, primary: true, derived: false }]);
  });

  it("masse med tetthet viser også volum; lite volum (< 60 ml) gir ts/ss", () => {
    // 30 g honning, tetthet 1,4 g/ml ⇒ ~21,4 ml (< 60) ⇒ ml + ts + ss.
    const options = displayUnitOptions({ quantity: 30, unit: "g" }, { densityGramPerMl: 1.4 });
    expect(units({ quantity: 30, unit: "g" }, { densityGramPerMl: 1.4 })).toEqual(["g", "ml", "ts", "ss"]);
    const ml = options.find((o) => o.unit === "ml")!;
    expect(ml.quantity).toBeCloseTo(30 / 1.4);
    expect(ml.derived).toBe(true);
    expect(options.find((o) => o.unit === "ts")!.quantity).toBeCloseTo(30 / 1.4 / ML_PER_TS);
  });

  it("masse med tetthet og stort volum (≥ 60 ml) gir ml, men IKKE ts/ss", () => {
    // 100 g vann, tetthet 1 ⇒ 100 ml (≥ 60) ⇒ g + ml, ingen ts/ss.
    expect(units({ quantity: 100, unit: "g" }, { densityGramPerMl: 1 })).toEqual(["g", "ml"]);
  });

  it("masse med standardvekt viser også stk", () => {
    // 110 g, 55 g/stk ⇒ 2 stk.
    const options = displayUnitOptions({ quantity: 110, unit: "g" }, { gramPerPiece: 55 });
    expect(units({ quantity: 110, unit: "g" }, { gramPerPiece: 55 })).toEqual(["g", "stk"]);
    expect(options.find((o) => o.unit === "stk")!.quantity).toBe(2);
  });

  it("volum < 60 ml gir ts/ss deterministisk (derived=false), uten tetthet", () => {
    const options = displayUnitOptions({ quantity: 15, unit: "ml" });
    expect(units({ quantity: 15, unit: "ml" })).toEqual(["ml", "ts", "ss"]);
    expect(options.find((o) => o.unit === "ts")!.quantity).toBe(15 / ML_PER_TS);
    expect(options.find((o) => o.unit === "ss")!.derived).toBe(false);
  });

  it("volum nøyaktig på 60 ml-terskelen gir IKKE ts/ss (≥ terskel = bare ml)", () => {
    expect(units({ quantity: SMALL_VOLUME_ML_THRESHOLD, unit: "ml" })).toEqual(["ml"]);
  });

  it("volum med tetthet viser også gram", () => {
    const options = displayUnitOptions({ quantity: 200, unit: "ml" }, { densityGramPerMl: 0.9 });
    expect(units({ quantity: 200, unit: "ml" }, { densityGramPerMl: 0.9 })).toEqual(["ml", "g"]);
    expect(options.find((o) => o.unit === "g")!.quantity).toBeCloseTo(180);
  });

  it("ignorerer ugyldig tetthet/standardvekt (≤ 0)", () => {
    expect(units({ quantity: 100, unit: "g" }, { densityGramPerMl: 0, gramPerPiece: -5 })).toEqual(["g"]);
  });

  it("behandler et tetthets-utledet volum som EGENTLIG er 60 ml som stort, tross flyttall (Codex P2)", () => {
    // 66 g / 1,1 g/ml === 59.99999999999999 i JS, men det er nøyaktig 60 ml ⇒ kun g + ml, ingen ts/ss.
    expect(66 / 1.1).toBeLessThan(60); // bekreft flyttalls-fellen
    expect(units({ quantity: 66, unit: "g" }, { densityGramPerMl: 1.1 })).toEqual(["g", "ml"]);
  });
});
