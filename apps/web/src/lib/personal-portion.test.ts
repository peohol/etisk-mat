import { describe, expect, it } from "vitest";
import { type PersonalPortion, personalPortionFactor } from "@etisk-mat/domain";
import { committedSiteViews } from "@/lib/committed-basis";
import { defaultTargetKcal, recipeScale, targetExplanation } from "./personal-portion";

const views = committedSiteViews();
const view = (slug: string) => views.find((candidate) => candidate.slug === slug)!;

describe("kcal-målet i de ekte rettene", () => {
  it("treffer målet for alle hele måltider, eller stopper på 1,5 ganger vanlig vekt", () => {
    const meals = views.filter(({ personalPortion }) => personalPortion?.covers === "retten");
    expect(meals.length).toBeGreaterThan(10);
    for (const { title, personalPortion, energyPerServingKcal } of meals) {
      const factor = personalPortionFactor(600, personalPortion);
      const reached = factor * energyPerServingKcal!;
      // En lett rett med mye vekt når taket først.
      if (reached < 599.99) expect(factor, title).toBe(personalPortion!.maxFactor);
      else expect(reached, title).toBeCloseTo(600);
    }
    // Auberginepanne: 347 kcal og ca. 475 g. 1,5 × 600 g er 900 g, altså 1,9 ganger porsjonen.
    const aubergine = view("auberginepanne-med-kikerter-og-brokkoli").personalPortion;
    expect(personalPortionFactor(600, aubergine)).toBeCloseTo(600 / 347, 2);
    expect(personalPortionFactor(800, aubergine)).toBeCloseTo(900 / 475, 1);
  });

  it("regner med potetene til frikadellene, og lar salsa og bananbrød være", () => {
    // Retten har 378 kcal, og 170 g poteter har 168.
    const meatballs = view("frikadeller-av-kalv-og-svin").personalPortion;
    expect(personalPortionFactor(600, meatballs)).toBeCloseTo(600 / 546, 2);
    for (const slug of ["salsa", "bananbrod"])
      expect(personalPortionFactor(600, view(slug).personalPortion), slug).toBe(1);
  });

  it("endrer ingen retter uten mål", () => {
    for (const recipe of views) expect(recipeScale(recipe, recipe.servings, null)).toBe(1);
  });
});

describe("hvor mye mat det skal lages", () => {
  const meal: PersonalPortion = { covers: "retten", mealKcal: 400, maxFactor: 2 };

  it("ganger antallet med størrelsen på porsjonen", () => {
    // 6 av 4 porsjoner, hver 1,5 ganger så stor.
    expect(recipeScale({ servings: 4, personalPortion: meal }, 6, 600)).toBeCloseTo(2.25);
    expect(recipeScale({ servings: 4, personalPortion: null }, 6, 600)).toBe(1.5);
  });

  it("bruker målet i alle oppskrifter bare når brukeren har valgt det", () => {
    expect(defaultTargetKcal({ applyTargetKcalAsDefault: true, targetKcal: 700 })).toBe(700);
    expect(defaultTargetKcal({ applyTargetKcalAsDefault: false, targetKcal: 700 })).toBeNull();
    expect(defaultTargetKcal(undefined)).toBeNull();
  });

  it("forklarer hva målet gjorde, og hvorfor porsjonen stoppet", () => {
    expect(targetExplanation(600, meal, 400)).toBe("Porsjonen gir ca. 600 kcal.");
    expect(targetExplanation(1000, meal, 400)).toBe(
      "Porsjonen gir ca. 800 kcal. Mer enn dette ville blitt en uvanlig stor porsjon.",
    );
    // 400 kcal med 200 kcal ris.
    const withRice: PersonalPortion = { ...meal, covers: "retten_og_tilbehoret", mealKcal: 600 };
    expect(targetExplanation(750, withRice, 400)).toBe(
      "Med tilbehøret gir måltidet ca. 750 kcal, og retten alene ca. 500 kcal.",
    );
    const cake: PersonalPortion = { ...meal, covers: "del_av_maltidet", mealKcal: 600 };
    expect(targetExplanation(600, cake, 250)).toContain("porsjonen er uendret.");
    // 800 av 600 er en tredjedel mer.
    expect(targetExplanation(800, cake, 250)).toContain("gir ca. 330 kcal.");
  });
});
