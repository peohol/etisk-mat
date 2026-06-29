import { describe, expect, it } from "vitest";
import { energyBaseForScaling } from "./energyBase";
import type { RecipeNutrientsPerServing } from "./recipeNutrients";

/**
 * Bygger et minimalt `RecipeNutrientsPerServing`-objekt for å teste `energyBaseForScaling` isolert.
 * Bare feltene funksjonen leser settes meningsfullt; resten får trygge standardverdier.
 */
function nutrients(opts: {
  kcalPerServing?: number;
  complete?: boolean;
  coveredMassGrams?: number;
  totalResolvedMassGrams?: number;
  massCoverage?: number;
  unresolvedLines?: number;
  omitKcal?: boolean;
}): RecipeNutrientsPerServing {
  const {
    kcalPerServing = 400,
    complete = true,
    coveredMassGrams = 1000,
    totalResolvedMassGrams = 1000,
    massCoverage = 1,
    unresolvedLines = 0,
    omitKcal = false,
  } = opts;
  return {
    servings: 2,
    totalResolvedMassGrams,
    estimatedServingMassGrams: totalResolvedMassGrams / 2,
    massCoverage,
    resolvedLines: 2,
    totalLines: 2,
    unresolvedMassLines: Array.from({ length: unresolvedLines }, (_, i) => ({
      ingredientId: `missing-${i}`,
      reason: "missing_ingredient" as const,
    })),
    nutrientsPerServing: {},
    energyPerServing: omitKcal
      ? {}
      : {
          kcal: {
            amountPerServing: kcalPerServing,
            contributingLines: 2,
            complete,
            coveredMassGrams,
          },
        },
    micronutrientsPerServing: {},
    complete,
    caveats: [],
  };
}

describe("energyBaseForScaling", () => {
  it("bruker basen direkte når energien er 100 % kildebelagt", () => {
    const r = energyBaseForScaling(nutrients({ kcalPerServing: 500 }));
    expect(r).not.toBeNull();
    expect(r?.baseKcalPerServing).toBeCloseTo(500, 6);
    expect(r?.isEstimate).toBe(false);
  });

  it("returnerer null når det ikke finnes kcal-bevis", () => {
    expect(energyBaseForScaling(nutrients({ omitKcal: true }))).toBeNull();
  });

  it("returnerer null når basen ikke er et gyldig positivt tall", () => {
    expect(energyBaseForScaling(nutrients({ kcalPerServing: 0 }))).toBeNull();
  });

  it("justerer basen OPP proporsjonalt med energidekningen og merker som anslag", () => {
    // 95 % av den løste massen hadde kcal-bevis ⇒ delsum 380 løftes til 380 / 0,95 = 400.
    const r = energyBaseForScaling(
      nutrients({
        kcalPerServing: 380,
        complete: false,
        coveredMassGrams: 950,
        totalResolvedMassGrams: 1000,
        massCoverage: 1,
      }),
    );
    expect(r).not.toBeNull();
    expect(r?.baseKcalPerServing).toBeCloseTo(400, 6);
    expect(r?.isEstimate).toBe(true);
  });

  it("oppjusteringen reduserer skaleringsfaktoren (mindre overdriv enn rå delsum)", () => {
    const target = 600;
    const partial = nutrients({
      kcalPerServing: 380,
      complete: false,
      coveredMassGrams: 950,
      totalResolvedMassGrams: 1000,
      massCoverage: 1,
    });
    const corrected = energyBaseForScaling(partial)!.baseKcalPerServing;
    const naiveFactor = target / 380; // ville overdrevet
    const correctedFactor = target / corrected;
    expect(correctedFactor).toBeLessThan(naiveFactor);
  });

  it("returnerer null når energidekningen er under terskelen (0,9)", () => {
    const r = energyBaseForScaling(
      nutrients({
        kcalPerServing: 360,
        complete: false,
        coveredMassGrams: 850, // 0,85 < 0,9
        totalResolvedMassGrams: 1000,
        massCoverage: 1,
      }),
    );
    expect(r).toBeNull();
  });

  it("returnerer null når masse-dekningen er under terskelen (0,9)", () => {
    const r = energyBaseForScaling(
      nutrients({
        kcalPerServing: 380,
        complete: false,
        coveredMassGrams: 1000,
        totalResolvedMassGrams: 1000,
        massCoverage: 0.8, // for mange linjer uten masse
        unresolvedLines: 1,
      }),
    );
    expect(r).toBeNull();
  });

  it("respekterer en snillere terskel via minCoverage", () => {
    const partial = nutrients({
      kcalPerServing: 340,
      complete: false,
      coveredMassGrams: 850, // 0,85
      totalResolvedMassGrams: 1000,
      massCoverage: 0.85,
      unresolvedLines: 1,
    });
    expect(energyBaseForScaling(partial)).toBeNull(); // standard 0,9
    const lenient = energyBaseForScaling(partial, { minCoverage: 0.8 });
    expect(lenient).not.toBeNull();
    expect(lenient?.baseKcalPerServing).toBeCloseTo(340 / 0.85, 6);
    expect(lenient?.isEstimate).toBe(true);
  });

  it("ugyldig minCoverage faller tilbake til standarden (0,9)", () => {
    const partial = nutrients({
      complete: false,
      coveredMassGrams: 850,
      totalResolvedMassGrams: 1000,
    });
    expect(energyBaseForScaling(partial, { minCoverage: 0 })).toBeNull();
    expect(energyBaseForScaling(partial, { minCoverage: 2 })).toBeNull();
  });
});
