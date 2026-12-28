import { describe, expect, it } from "vitest";
import { bandItemForm, ediblePrice } from "./ediblePrice";

describe("ediblePrice (issue #645)", () => {
  it("egg: per stykk rettes ikke, per kilo med skall deles på 0,88", () => {
    expect(ediblePrice({ nokPerKg: 60.51, basis: "piece", itemForm: "whole" }, 0.88).nokPerKg).toBe(
      60.51,
    );
    // 64,81 / 0,88 = 73,648.
    expect(
      ediblePrice({ nokPerKg: 64.81, basis: "weight", itemForm: "whole" }, 0.88).nokPerKg,
    ).toBeCloseTo(73.648, 3);
  });

  it("et umerket spenn av stykkpriser er alt per spiselig kilo", () => {
    expect(
      ediblePrice({ nokPerKg: 60, nokPerKgLow: 50, nokPerKgHigh: 90, basis: "piece" }, 0.88),
    ).toEqual({ nokPerKg: 60, nokPerKgLow: 50, nokPerKgHigh: 90 });
  });

  it("spennet omslutter hovedtallet når varene er av ulik type", () => {
    // Hel til 40 med 50 % = 80. Rensede ender på 30 og 60 ligger begge under.
    expect(
      ediblePrice(
        {
          nokPerKg: 40,
          nokPerKgLow: 30,
          nokPerKgHigh: 60,
          basis: "weight",
          itemForm: "whole",
          lowItemForm: "edible",
          highItemForm: "edible",
        },
        0.5,
      ),
    ).toEqual({ nokPerKg: 80, nokPerKgLow: 30, nokPerKgHigh: 80 });
  });

  it("sier hvorfor prisen ikke kunne rettes, også når det gjelder en ende av spennet", () => {
    expect(ediblePrice({ nokPerKg: 10, basis: "weight" }, 0.5)).toEqual({
      nokPerKg: 10,
      gap: "missing_item_form",
    });
    expect(ediblePrice({ nokPerKg: 10, basis: "weight", itemForm: "whole" }, undefined)).toEqual({
      nokPerKg: 10,
      gap: "missing_edible_fraction",
    });
    expect(
      ediblePrice(
        { nokPerKg: 10, nokPerKgLow: 8, nokPerKgHigh: 12, basis: "weight", itemForm: "edible" },
        0.5,
      ).gap,
    ).toBe("missing_item_form");
    expect(ediblePrice({ nokPerKg: 10, basis: "weight" }, 1)).toEqual({ nokPerKg: 10 });
  });

  it("en stykkpris i spennet lagres som spiselig vekt", () => {
    expect(bandItemForm({ basis: "piece", itemForm: "whole" })).toBe("edible");
    expect(bandItemForm({ basis: "weight", itemForm: "whole" })).toBe("whole");
  });
});
