import { describe, expect, it } from "vitest";
import { expandBorrowsFor, unionBorrows } from "@/data/ingredient-data-borrow";
import { loadFallbackRecipes } from "@/data/pipeline-corpus";
import { pipelineRecipeView, recipeUnresolvedWeightLines } from "./recipe-data";

// Datalån slår ut i oppskriftsskåringen (ADR 0131, slice 4b): `pipelineRecipeView` tar en datalån-
// utvidelse, så et lån (seed eller DB∪seed) påvirker masse/næring/skår. Vi sammenligner med en TOM
// utvidelse (ingen lån) for å bevise at parameteren faktisk er koblet inn i skåringen.
const EMPTY_EXPANSION = expandBorrowsFor([]);

function recipeBySlug(slug: string) {
  const recipe = loadFallbackRecipes().find((r) => r.slug === slug);
  if (!recipe) throw new Error(`Mangler testoppskrift ${slug}`);
  return recipe;
}

/** Rettens helseskår-VERDI (tidsstempel-uavhengig, i motsetning til hele scores-objektet). */
function healthValue(view: { scores: { dimension: string; value: number }[] }): number | undefined {
  return view.scores.find((s) => s.dimension === "health")?.value;
}

describe("pipelineRecipeView – datalån påvirker skåringen (slice 4b)", () => {
  it("kajennepepper-lånet gir «Krydret tomatsuppe» mer kcal-dekning enn uten lån", () => {
    const recipe = recipeBySlug("krydret-tomatsuppe");
    const withSeedBorrow = pipelineRecipeView(recipe); // kajennepepper låner næring fra chilipulver
    const withoutBorrow = pipelineRecipeView(recipe, EMPTY_EXPANSION);

    // Med lånet er kcal kildebelagt; uten lånet endres dekningen (verdi og/eller anslags-flagg).
    expect(withSeedBorrow.energyPerServingKcal).not.toBeNull();
    const changed =
      withoutBorrow.energyPerServingKcal !== withSeedBorrow.energyPerServingKcal ||
      withoutBorrow.energyPerServingKcalIsEstimate !==
        withSeedBorrow.energyPerServingKcalIsEstimate;
    expect(changed).toBe(true);
  });

  it("et DB-lån (union over seed) som bytter utlåner gir en annen helseskår enn seed", () => {
    const recipe = recipeBySlug("krydret-tomatsuppe"); // kajennepepper låner fra chilipulver i seed
    const seedView = pipelineRecipeView(recipe);

    // DB-overstyring: kajennepepper låner heller fra gulrot (annet næringsprofil). DB vinner per låntaker.
    const dbExpansion = expandBorrowsFor(
      unionBorrows(
        [
          {
            ingredientId: "ing-kajennepepper",
            nutritionFromId: "ing-mvt-chilipulver",
            densityFromId: "ing-mvt-chilipulver",
            rationale: "seed",
          },
        ],
        [{ ingredientId: "ing-kajennepepper", nutritionFromId: "ing-mvt-gulrot", rationale: "db" }],
      ),
    );
    const dbView = pipelineRecipeView(recipe, dbExpansion);

    // Ulik utlåner-næring ⇒ massevektet helseskår skal skille seg.
    expect(healthValue(seedView)).toBeDefined();
    expect(healthValue(dbView)).not.toBe(healthValue(seedView));
  });

  it("standard (seed) utvidelse gir uendret resultat – ingen regresjon på den raske stien", () => {
    const recipe = recipeBySlug("krydret-tomatsuppe");
    const a = pipelineRecipeView(recipe);
    const b = pipelineRecipeView(recipe); // default seed begge
    // Sammenlign tidsstempel-uavhengige verdier (hele scores-objektet bærer `computedAt`).
    expect(healthValue(a)).toBe(healthValue(b));
    expect(a.energyPerServingKcal).toBe(b.energyPerServingKcal);
  });
});

describe("vekt fra reservekildene når ingrediensen bare låner næring (#1175)", () => {
  // Allehånde låner næring, men verken vekt eller spiselig andel. Vekten finnes bare hos USDA.
  const expansion = expandBorrowsFor([
    {
      ingredientId: "ing-allehande",
      nutritionFromId: "ing-mvt-kanel",
      nutritionMatch: "proxy",
      rationale: "Test.",
    },
  ]);
  const recipe = {
    ...recipeBySlug("krydret-tomatsuppe"),
    ingredients: [
      {
        ingredientId: "ing-allehande",
        displayQuantity: 1,
        displayUnit: "ts" as const,
        canonicalQuantity: 5,
        canonicalUnit: "ml" as const,
        optional: false,
      },
    ],
  };

  it("lånet gir ikke vekt selv, så testen prøver reservekilden", () => {
    expect(expansion.borrowedDensityByIngredientId.has("ing-allehande")).toBe(false);
    expect(expansion.edibleFractionByIngredientId.has("ing-allehande")).toBe(false);
  });

  it("vurderingen av om retten er klar, finner vekten", () => {
    expect(recipeUnresolvedWeightLines(recipe, expansion)).toEqual([]);
  });

  it("skåringen regner med vekten fra USDA", () => {
    // USDA 171315: én amerikansk teskje (4,929 ml) malt allehånde veier 1,9 g. 5 ml er 1,9 × 5 ÷ 4,929 = 1,93 g.
    const [line] = pipelineRecipeView(recipe, expansion).ingredientContributions;
    expect(line?.grams).toBeCloseTo(1.93, 2);
  });
});
