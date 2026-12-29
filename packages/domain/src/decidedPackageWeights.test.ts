import { describe, expect, it } from "vitest";
import { withDecidedPackageWeights } from "./packageWeightNote";
import { RecipeIngredient } from "./recipe";

const line = (over: object = {}) =>
  RecipeIngredient.parse({
    ingredientId: "ing-basilikum",
    displayQuantity: 1,
    displayUnit: "stk",
    countedUnit: "bunt",
    sourceLines: ["1 bunt basilikum"],
    ...over,
  });
const decided = line({
  canonicalQuantity: 13,
  canonicalUnit: "g",
  note: "vanlig norsk bunt, 13 g spiselig vekt; gammelt notat",
});

describe("withDecidedPackageWeights (#985)", () => {
  it("beholder den godkjente pakkevekten på nøyaktig den samme linjen, med linjens eget notat", () => {
    expect(withDecidedPackageWeights([line({ note: "hakket" })], [decided])).toEqual([
      {
        ...decided,
        note: "vanlig norsk bunt, 13 g spiselig vekt; hakket",
      },
    ]);
  });

  it("bryr seg ikke om at modellen nevner «fersk» bare den ene gangen", () => {
    const fresh = line({ condition: "fersk" });
    expect(withDecidedPackageWeights([fresh], [decided])[0]?.canonicalQuantity).toBe(13);
  });

  it.each<[string, object]>([
    ["en annen kildelinje", { sourceLines: ["1 stor bunt basilikum"] }],
    ["et annet antall", { displayQuantity: 2 }],
    ["en annen ingrediens", { ingredientId: "ing-persille" }],
    ["en annen tilstand", { condition: "tørket" }],
    ["ingen kildelinje", { sourceLines: undefined }],
  ])("bruker den ikke på %s", (_name, over) => {
    const next = line(over);
    expect(withDecidedPackageWeights([next], [decided])).toEqual([next]);
  });

  it("bruker den ikke når linjen står flere ganger, eller vekten ikke var en pakkevekt", () => {
    const twice = [line(), line()];
    expect(withDecidedPackageWeights(twice, [decided])).toEqual(twice);
    expect(withDecidedPackageWeights([line()], [decided, decided])).toEqual([line()]);
    const other = { ...decided, note: "etter smak" };
    expect(withDecidedPackageWeights([line()], [other])).toEqual([line()]);
  });

  it("rører ikke en vekt linjen alt har", () => {
    const own = line({ canonicalQuantity: 20, canonicalUnit: "g" });
    expect(withDecidedPackageWeights([own], [decided])).toEqual([own]);
  });
});
