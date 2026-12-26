import { describe, expect, it, vi } from "vitest";
import { gapDimensionKey, IngredientReviewDecision, Recipe } from "@etisk-mat/domain";

vi.mock("server-only", () => ({}));

const { resumeStatus } = await import("./recipe-readiness");
const isReadyToResume = (...args: Parameters<typeof resumeStatus>) => resumeStatus(...args).ready;

const TS = "2026-12-26T06:30:00.000Z";
const line = (ingredientId: string, grams: number) => ({
  ingredientId,
  displayQuantity: grams,
  displayUnit: "g",
  canonicalQuantity: grams,
  canonicalUnit: "g",
});
const recipe = Recipe.parse({
  id: "recipe-test",
  title: "Test",
  slug: "test",
  servings: 2,
  ingredients: [
    line("ing-melk", 200),
    line("ing-lonnesirup", 30),
    { ingredientId: "ing-bacon", unspecifiedQuantity: true, note: "til servering" },
  ],
  steps: ["Bland."],
  source: { id: "srcm-x", sourceType: "other", title: "Test", retrievedAt: TS },
  createdAt: TS,
  updatedAt: TS,
});

const coverage = (extra: Partial<Parameters<typeof isReadyToResume>[2]> = {}) => ({
  measuredIds: new Set(["ing-melk", "ing-lonnesirup"]),
  gapKeys: new Set<string>(),
  closedKeys: new Set<string>(),
  decisions: [],
  ...extra,
});
const nutritionGap = new Set([gapDimensionKey("ing-lonnesirup", "nutrition")]);
const allWeighed = () => [];
/** Ingen av ingrediensene i lista har beregnbar vekt. */
const withoutWeight =
  (...ids: string[]) =>
  (measured: Recipe) =>
    measured.ingredients.filter((item) => ids.includes(item.ingredientId));

describe("isReadyToResume", () => {
  it("er klar når alle linjer med mengde har næring", () => {
    expect(isReadyToResume(recipe, allWeighed, coverage())).toBe(true);
  });

  it("venter mens et næringshull står åpent, og går videre når det er «ikke aktuelt»", () => {
    expect(isReadyToResume(recipe, allWeighed, coverage({ gapKeys: nutritionGap }))).toBe(false);
    expect(
      isReadyToResume(
        recipe,
        allWeighed,
        coverage({ gapKeys: nutritionGap, closedKeys: nutritionGap }),
      ),
    ).toBe(true);
  });

  it("venter på et utkast som ikke er vurdert ennå (det er ikke målt)", () => {
    expect(
      isReadyToResume(recipe, allWeighed, coverage({ measuredIds: new Set(["ing-melk"]) })),
    ).toBe(false);
  });

  it("måler et sammenslått utkast på ingrediensen det ble slått sammen med", () => {
    const decisions = [
      IngredientReviewDecision.parse({
        id: "11111111-1111-4111-8111-111111111111",
        ingredientId: "ing-lonnesirup",
        decision: "matched_existing",
        matchedIngredientId: "ing-sirup",
        createdAt: TS,
        updatedAt: TS,
      }),
    ];
    const measuredIds = new Set(["ing-melk", "ing-sirup"]);
    expect(isReadyToResume(recipe, allWeighed, coverage({ measuredIds, decisions }))).toBe(true);
    // Også vekten: at utkastet mangler vekt, betyr ingenting når målet har den, og omvendt.
    const ready = (...ids: string[]) =>
      isReadyToResume(
        recipe,
        withoutWeight("ing-melk", ...ids),
        coverage({ measuredIds, decisions }),
      );
    expect(ready("ing-lonnesirup")).toBe(true);
    expect(ready("ing-sirup")).toBe(false);
  });

  it("er ikke klar når ingen linje har beregnbar vekt", () => {
    expect(isReadyToResume(recipe, withoutWeight("ing-melk", "ing-lonnesirup"), coverage())).toBe(
      false,
    );
  });

  it("sier hva oppskriften mangler når den fortsatt holdes tilbake", () => {
    expect(resumeStatus(recipe, allWeighed, coverage({ gapKeys: nutritionGap })).missing).toEqual([
      { ingredientId: "ing-lonnesirup", lacks: "nutrition" },
    ]);
    // Uten en eneste linje med vekt kan ingenting skåres, og da er det vekten som mangler.
    expect(
      resumeStatus(recipe, withoutWeight("ing-melk", "ing-lonnesirup"), coverage()).missing,
    ).toEqual([
      { ingredientId: "ing-melk", lacks: "weight" },
      { ingredientId: "ing-lonnesirup", lacks: "weight" },
    ]);
    // Mangler bare én linje vekt, holder den ikke igjen.
    expect(resumeStatus(recipe, withoutWeight("ing-lonnesirup"), coverage())).toEqual({
      ready: true,
      missing: [],
    });
  });
});
