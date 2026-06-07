import { describe, expect, it } from "vitest";
import { displayToCanonical, ML_PER_SS, ML_PER_TS } from "./units";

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
