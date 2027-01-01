import { describe, expect, it } from "vitest";
import { gapDimensionKey, PORTION_REFERENCE_VERSION, type RecipePortions } from "@etisk-mat/domain";
import {
  groupRecipeDataGaps,
  hasServingsGap,
  missingGapDimensions,
  recipeDataGapsWithClosed,
  recipeOpenDataGaps,
  servingsDataGap,
  withoutClosedGaps,
  withoutHandledWelfareGaps,
  type GapLike,
} from "./ingredient-gaps-core";

const gaps: GapLike[] = [
  { ingredientId: "ing-vann", name: "Vann", missing: ["environment", "price"] },
  { ingredientId: "ing-laurbaer", name: "Laurbærblad", missing: ["environment"] },
  { ingredientId: "ing-ost", name: "Parmesan", missing: ["welfare"] },
];

describe("missingGapDimensions", () => {
  it("tar bare med dyrevelferd når den er relevant", () => {
    expect(
      missingGapDimensions({
        hasNutrition: true,
        hasEnvironment: false,
        welfareApplicable: false,
        hasWelfare: false,
        hasPrice: true,
      }),
    ).toEqual(["environment"]);
  });
});

describe("withoutClosedGaps (ADR 0190)", () => {
  it("fjerner hull som er godkjent som «ikke aktuelt» og dropper ingredienser uten hull", () => {
    const closed = new Set([
      gapDimensionKey("ing-vann", "environment"),
      gapDimensionKey("ing-laurbaer", "environment"),
    ]);
    expect(withoutClosedGaps(gaps, closed)).toEqual([
      { ingredientId: "ing-vann", name: "Vann", missing: ["price"] },
      { ingredientId: "ing-ost", name: "Parmesan", missing: ["welfare"] },
    ]);
  });

  it("endrer ingenting uten lukkede hull", () => {
    expect(withoutClosedGaps(gaps, new Set())).toEqual(gaps);
  });
});

describe("recipeDataGapsWithClosed (#938)", () => {
  it("et avklart hull som er åpent i oppskriften, sier hvorfor", () => {
    const closed = new Set(["ing-vann::environment", "ing-vann::price"]);
    const gapsOf = (closedHere: Set<string>) =>
      recipeDataGapsWithClosed(["ing-vann"], gaps, closed, closedHere, []);
    expect(gapsOf(closed)).toEqual([]);
    expect(gapsOf(new Set(["ing-vann::price"]))).toEqual([
      {
        ingredientId: "ing-vann",
        name: "Vann (mer enn 1 ss i oppskriften)",
        dimension: "environment",
      },
    ]);
  });
});

describe("recipeOpenDataGaps (ADR 0190)", () => {
  it("gir hullene for oppskriftens ingredienser i oppskriftens rekkefølge, én gang hver", () => {
    expect(
      recipeOpenDataGaps(["ing-laurbaer", "ing-linser", "ing-vann", "ing-laurbaer"], gaps),
    ).toEqual([
      { ingredientId: "ing-laurbaer", name: "Laurbærblad", dimension: "environment" },
      { ingredientId: "ing-vann", name: "Vann", dimension: "environment" },
      { ingredientId: "ing-vann", name: "Vann", dimension: "price" },
    ]);
  });

  it("tar med linjer uten vekt som eget punkt, én gang per ingrediens (#582)", () => {
    expect(
      recipeOpenDataGaps(["ing-linser"], gaps, [
        { ingredientId: "ing-laurbaer", name: "Laurbærblad" },
        { ingredientId: "ing-laurbaer", name: "Laurbærblad" },
      ]),
    ).toEqual([{ ingredientId: "ing-laurbaer", name: "Laurbærblad", dimension: "weight" }]);
  });

  it("er tom når ingen ingredienser har hull (publiseringsklar)", () => {
    expect(recipeOpenDataGaps(["ing-linser", "ing-gulrot"], gaps)).toEqual([]);
  });
});

describe("groupRecipeDataGaps", () => {
  it("grupperer per område i fast rekkefølge", () => {
    const recipeGaps = recipeOpenDataGaps(["ing-ost", "ing-vann", "ing-laurbaer"], gaps);
    expect(groupRecipeDataGaps(recipeGaps)).toEqual([
      { dimension: "environment", names: ["Vann", "Laurbærblad"] },
      { dimension: "welfare", names: ["Parmesan"] },
      { dimension: "price", names: ["Vann"] },
    ]);
  });
});

describe("servingsDataGap (#674)", () => {
  const reviewed = (servings: number): RecipePortions => ({
    source: {},
    review: {
      servings,
      reason: "Vanlig porsjon.",
      certainty: "høy",
      reference: PORTION_REFERENCE_VERSION,
    },
  });

  it("melder en porsjon som ikke er vurdert, eller er vurdert for et annet antall", () => {
    const names = ["porsjonen er ikke vurdert (4)"];
    for (const recipe of [{ servings: 4 }, { servings: 4, portions: reviewed(6) }])
      expect(groupRecipeDataGaps(servingsDataGap(recipe))).toEqual([
        { dimension: "servings", names },
      ]);
  });

  it("melder et anslått antall porsjoner som hull, og ingenting når porsjonen er vurdert", () => {
    const gaps = servingsDataGap({ servings: 4, servingsNotInSource: true });
    expect(groupRecipeDataGaps(gaps)).toEqual([
      { dimension: "servings", names: ["ikke ett bestemt antall i kilden (anslag: 4)"] },
    ]);
    expect(hasServingsGap(gaps)).toBe(true);
    expect(servingsDataGap({ servings: 4, portions: reviewed(4) })).toEqual([]);
    expect(
      servingsDataGap({
        servings: 4,
        servingsNotInSource: true,
        servingsEstimateApproved: true,
        portions: reviewed(4),
      }),
    ).toEqual([]);
    expect(
      hasServingsGap(
        recipeOpenDataGaps(
          ["ing-ost"],
          [{ ingredientId: "ing-ost", name: "Ost", missing: ["price"] }],
        ),
      ),
    ).toBe(false);
  });
});

describe("withoutHandledWelfareGaps (#756)", () => {
  const welfare = (ingredientId: string) =>
    ({ ingredientId, name: ingredientId, dimension: "welfare" }) as const;
  const price = { ingredientId: "ing-honning", name: "Honning", dimension: "price" } as const;
  const handled = new Set(["ing-honning", "ing-ost"]);
  const isLasting = (id: string) => id !== "ing-ost";

  it("et velferdshull skåren tar høyde for, stopper ikke, men andre hull gjør det", () => {
    expect(withoutHandledWelfareGaps([welfare("ing-honning"), price], handled, isLasting)).toEqual([
      price,
    ]);
  });

  it("et hull agentene kan fylle, stopper fortsatt", () => {
    expect(withoutHandledWelfareGaps([welfare("ing-ost")], handled, isLasting)).toEqual([
      welfare("ing-ost"),
    ]);
  });

  it("et hull skåren ikke har tatt høyde for (ukjent vekt eller kalorier), stopper fortsatt", () => {
    expect(withoutHandledWelfareGaps([welfare("ing-gelatin")], handled, isLasting)).toEqual([
      welfare("ing-gelatin"),
    ]);
  });
});
