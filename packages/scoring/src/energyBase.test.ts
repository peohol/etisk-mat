import { describe, expect, it } from "vitest";
import { energyBaseForScaling } from "./energyBase";
import type { MassResolutionReason } from "./mass";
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
  resolvedLines?: number;
  totalLines?: number;
  unresolvedLines?: number;
  /** Eksplisitte uløste linjer med valgfri øvre masse-grense + årsak (overstyrer `unresolvedLines`). */
  unresolved?: { upperBoundGrams?: number; reason?: MassResolutionReason }[];
  omitKcal?: boolean;
}): RecipeNutrientsPerServing {
  const {
    kcalPerServing = 400,
    complete = true,
    coveredMassGrams = 1000,
    totalResolvedMassGrams = 1000,
    massCoverage = 1,
    resolvedLines = 2,
    totalLines = 2,
    unresolvedLines = 0,
    unresolved,
    omitKcal = false,
  } = opts;
  const unresolvedMassLines = (
    unresolved ??
    Array.from(
      { length: unresolvedLines },
      () => ({}) as { upperBoundGrams?: number; reason?: MassResolutionReason },
    )
  ).map((l, i) => ({
    ingredientId: `missing-${i}`,
    lineIndex: i,
    reason: l.reason ?? ("missing_density" as MassResolutionReason),
    ...(l.upperBoundGrams !== undefined ? { upperBoundGrams: l.upperBoundGrams } : {}),
  }));
  return {
    servings: 2,
    totalResolvedMassGrams,
    estimatedServingMassGrams: totalResolvedMassGrams / 2,
    massCoverage,
    resolvedLines,
    totalLines,
    unresolvedMassLines,
    coverageBasis: { unresolvedMassLines, totalLines, resolvedLines, totalResolvedMassGrams },
    massComplete: unresolvedMassLines.length === 0,
    nutrientsPerServing: {},
    energyPerServing: omitKcal
      ? {}
      : {
          kcal: {
            amountPerServing: kcalPerServing,
            contributingLines: 2,
            notApplicableLines: 0,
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
        resolvedLines: 4,
        totalLines: 5,
        unresolvedLines: 1, // ubegrensbar (ingen upperBoundGrams) ⇒ linjebasert fallback: 4/5 = 0,8
      }),
    );
    expect(r).toBeNull();
  });

  it("slipper gjennom når uløst masse er neglisjerbar etter VEKT (bittesmå krydder)", () => {
    // Speiler «Krydret tomatsuppe»: linjebasert dekning er lav (krydder i ts), men de uløste linjene
    // veier nesten ingenting. Da skal vekt-dekningen tillate skalering selv om masseCoverage er 0,71.
    const r = energyBaseForScaling(
      nutrients({
        kcalPerServing: 870,
        complete: true, // alle LØSTE linjer har kcal
        coveredMassGrams: 1736,
        totalResolvedMassGrams: 1736,
        massCoverage: 0.71, // linjebasert ville blokkert (5/7)
        unresolved: [{ upperBoundGrams: 5 }, { upperBoundGrams: 1.25 }],
      }),
    );
    expect(r).not.toBeNull();
    expect(r?.isEstimate).toBe(true);
    expect(r?.baseKcalPerServing).toBeCloseTo(870, 6); // energidekning 100 % ⇒ ingen oppjustering
  });

  it("blokkerer når den begrensede uløste massen er for stor etter VEKT", () => {
    const r = energyBaseForScaling(
      nutrients({
        kcalPerServing: 400,
        complete: true,
        coveredMassGrams: 1000,
        totalResolvedMassGrams: 1000,
        massCoverage: 0.95, // linjebasert ville sluppet gjennom …
        unresolved: [{ upperBoundGrams: 200 }], // … men 1000 / 1200 = 0,83 etter vekt ⇒ null
      }),
    );
    expect(r).toBeNull();
  });

  it("faller tilbake til linjebasert dekning når en uløst linje ikke kan begrenses", () => {
    // Ubegrensbar uløst linje (telt vare uten kjent vekt): bruk den strenge linjebaserte masseCoverage.
    const pass = energyBaseForScaling(
      nutrients({
        kcalPerServing: 400,
        complete: true,
        coveredMassGrams: 1000,
        totalResolvedMassGrams: 1000,
        resolvedLines: 19,
        totalLines: 20, // 19/20 = 0,95
        unresolved: [{}], // ingen upperBoundGrams
      }),
    );
    expect(pass).not.toBeNull();
    const fail = energyBaseForScaling(
      nutrients({
        kcalPerServing: 400,
        complete: true,
        coveredMassGrams: 1000,
        totalResolvedMassGrams: 1000,
        resolvedLines: 4,
        totalLines: 5, // 4/5 = 0,8
        unresolved: [{}],
      }),
    );
    expect(fail).toBeNull();
  });

  it("respekterer en snillere terskel via minCoverage", () => {
    const partial = nutrients({
      kcalPerServing: 340,
      complete: false,
      coveredMassGrams: 850, // 0,85 ⇒ energiMassedekning er begrenseren
      totalResolvedMassGrams: 1000,
      resolvedLines: 19,
      totalLines: 20, // linjedekning 0,95 (ikke begrenseren)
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

  it("ignorerer «etter smak»-linjer (unspecified_quantity) i terskelen", () => {
    // Speiler «Amerikanske pannekaker»: eneste uløste linje er bevisst mengdeløst salt. Linjebasert
    // dekning er 5/6 = 0,83, men «etter smak»-linjen skal holdes utenfor ⇒ skalering tillates.
    const r = energyBaseForScaling(
      nutrients({
        kcalPerServing: 167,
        complete: true,
        coveredMassGrams: 445,
        totalResolvedMassGrams: 445,
        resolvedLines: 5,
        totalLines: 6,
        unresolved: [{ reason: "unspecified_quantity" }],
      }),
    );
    expect(r).not.toBeNull();
    expect(r?.isEstimate).toBe(true);
    expect(r?.baseKcalPerServing).toBeCloseTo(167, 6); // energidekning 100 % ⇒ ingen oppjustering
  });

  it("«etter smak» ekskluderes, men en telt vare uten vekt blokkerer fortsatt", () => {
    // 2 løste + 1 «etter smak» (ekskluderes) + 1 telt vare uten standardvekt (begrensbar = nei).
    // Effektiv linjedekning = 2 / (4 − 1) = 0,67 < 0,9 ⇒ null.
    const r = energyBaseForScaling(
      nutrients({
        kcalPerServing: 300,
        complete: true,
        coveredMassGrams: 400,
        totalResolvedMassGrams: 400,
        resolvedLines: 2,
        totalLines: 4,
        unresolved: [{ reason: "unspecified_quantity" }, { reason: "missing_canonical_mass" }],
      }),
    );
    expect(r).toBeNull();
  });
});
