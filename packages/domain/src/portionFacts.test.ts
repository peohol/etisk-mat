import { describe, expect, it } from "vitest";
import { PortionDecision } from "./recipePortions";
import { portionDecisionProblem, portionFacts } from "./portionFacts";
import type { Recipe } from "./recipe";
import { withPortionDecision } from "./recipeServings";

/** En middag som er et helt måltid. Rammen for middag er 400–800 kcal (docs/scoring/portion-reference-1.0.0.md). */
const dinner = (servings: number, source: object = { servings }): Recipe =>
  ({
    servings,
    ingredients: [{ ingredientId: "a" }],
    categories: { meals: ["middag"], servingRoles: ["hovedrett"], dishTypes: [] },
    portions: { source },
  }) as unknown as Recipe;

const TOTAL_KCAL = 2400;
const check = (recipe: Recipe, review: object, total: number | null = TOTAL_KCAL) => {
  const decision = PortionDecision.parse({
    review: { reason: "Vanlig middag.", certainty: "høy", ...review },
    completeFor: ["middag"],
  });
  const after = withPortionDecision(recipe, decision);
  const numbers = {
    energyPerServingKcal: total === null ? null : total / after.servings,
    ingredientContributions: [{ nutrients: {} }],
  };
  return portionDecisionProblem(
    after,
    portionFacts(after, numbers, new Map(), { needed: 0, all: 0 }),
  );
};

describe("en agents vurdering av porsjonen", () => {
  it("må si hvorfor tilbehøret er med", () => {
    const problem = (purpose?: "ernaering") => {
      const servedWith = [{ side: "kal" as const, inSource: false, purpose }];
      const after = dinner(4);
      const portions = { ...after.portions!, completeFor: ["middag" as const], servedWith };
      return portionDecisionProblem(
        { ...after, portions },
        { energy: null, cookedPerPersonGrams: 0, sides: { needed: 0, all: 0 } },
      );
    };
    expect(problem()).toBe("Si hvorfor tilbehøret er med (purpose): kal.");
    expect(problem("ernaering")).not.toContain("purpose");
  });

  it("godtar kildens antall når porsjonen er vanlig", () => {
    // 2400 / 4 = 600 kcal
    expect(check(dinner(4), { servings: 4 })).toBeNull();
  });

  it("lar kildens antall stå når det er innenfor", () => {
    expect(check(dinner(4), { servings: 5 })).toContain("Behold kildens antall (4)");
  });

  it("godtar bare det nærmeste antallet som er innenfor, når kildens er utenfor", () => {
    // 2400 / 2 = 1200 kcal, over 800. 3 gir 800, 4 gir 600.
    expect(check(dinner(2), { servings: 3 })).toBeNull();
    expect(check(dinner(2), { servings: 4 })).toContain("være 3");
    // 2400 / 8 = 300 kcal, under 400. 6 gir 400.
    expect(check(dinner(8), { servings: 6 })).toBeNull();
    expect(check(dinner(8), { servings: 5 })).toContain("være 6");
  });

  it("lar de øvre grensene gå foran når ikke noe antall er innenfor", () => {
    // 900 kcal og 500 g: 2 porsjoner gir 450 kcal, men 250 g er under 300 g. 1 porsjon gir 900 kcal, over 800.
    const review = { servings: 2, cookedGrams: { low: 500, high: 500, basis: "Test." } };
    const accepted = { signals: ["lite mat"], reason: "Energitett rett." };
    expect(check(dinner(4), review, 900)).toContain("mindre");
    expect(check(dinner(4), { ...review, accepted }, 900)).toBeNull();
    // 1 er over den øvre grensen, og 3 er lenger fra de nedre. Kildens 4 kan stå når avvikene er godtatt.
    const both = { signals: ["lite energi", "lite mat"], reason: "Energitett rett." };
    const tooMuch = { signals: ["mye energi"], reason: "Energitett rett." };
    expect(check(dinner(4), { ...review, servings: 1, accepted: tooMuch }, 900)).toContain(
      "være 2",
    );
    expect(check(dinner(4), { ...review, servings: 3, accepted: both }, 900)).toContain("være 2");
    expect(check(dinner(4), { ...review, servings: 4, accepted: both }, 900)).toBeNull();
  });

  it("beskytter et vanlig antall i kilden også når det er over 40", () => {
    // 24 000 / 50 = 480 kcal. 40 porsjoner gir 600, men kildens antall er alt vanlig.
    expect(check(dinner(50), { servings: 40 }, 24_000)).toContain("Behold kildens antall (50)");
    expect(check(dinner(50), { servings: 50 }, 24_000)).toBeNull();
  });

  it("lar ferdigvekten gjelde det foreslåtte antallet når noe av maten følger hver person", () => {
    // Kilden sier 2. 1800 g til fire, med 200 g og 100 kcal til hver: 1000 g og 1800 kcal deles.
    // 3 gir 1000 / 3 + 200 = 533 g og 700 kcal, og er nærmest 2 (som gir 1000 kcal).
    const problem = (servings: number, cookedGrams: number) => {
      const perPerson = { ingredientId: "a", gramPerServing: 200 };
      const recipe = { ...dinner(2), ingredients: [perPerson] } as unknown as Recipe;
      const cooked = { low: cookedGrams, high: cookedGrams, basis: "Test." };
      const review = { servings, reason: "Test.", certainty: "høy", cookedGrams: cooked };
      const after = withPortionDecision(
        recipe,
        PortionDecision.parse({ review, completeFor: ["middag"] }),
      );
      const numbers = {
        energyPerServingKcal: 1800 / servings + 100,
        ingredientContributions: [{ nutrients: { kcal: 100 * servings } }],
      };
      return portionDecisionProblem(
        after,
        portionFacts(after, numbers, new Map(), { needed: 0, all: 0 }),
      );
    };
    expect(problem(4, 1800)).toContain("være 3");
    expect(problem(3, 1600)).toBeNull();
  });

  it("holder på kildens antall når ikke noe antall holder seg under de øvre grensene", () => {
    // 40 porsjoner er det meste koden prøver: 40 000 kcal gir fortsatt 1000 kcal.
    const accepted = { signals: ["mye energi"], reason: "Test." };
    expect(check(dinner(4), { servings: 5, accepted }, 40_000)).toContain("Behold kildens antall");
    expect(check(dinner(4), { servings: 4, accepted }, 40_000)).toBeNull();
  });

  it("krever at hvert avvik er godtatt ved navn, og bare de som finnes", () => {
    const accepted = { signals: ["mye energi"], reason: "Festmat." };
    expect(check(dinner(2), { servings: 2 })).toContain("mer energi");
    expect(check(dinner(2), { servings: 2, accepted })).toBeNull();
    expect(check(dinner(4), { servings: 4, accepted })).toContain("mye energi");
  });

  it("velger fritt når kilden ikke oppgir personer, men må fortsatt treffe rammen", () => {
    const estimate = { ...dinner(2, {}), servingsNotInSource: true as const };
    expect(check(estimate, { servings: 4 })).toBeNull();
    expect(check(estimate, { servings: 1 })).toContain("mer energi");
  });

  it("tar antallet for kildens når det verken er merket som anslag eller har kildens ord", () => {
    const { portions: _portions, ...old } = dinner(2);
    for (const recipe of [old, dinner(2, {})]) {
      expect(check(recipe, { servings: 4 })).toContain("være 3");
      expect(check(recipe, { servings: 4 }, null)).toContain("For lite av energien");
    }
    const accepted = { signals: ["mye energi"], reason: "Festmat." };
    const kept = { review: { servings: 2, reason: "Test.", certainty: "høy" as const, accepted } };
    const after = withPortionDecision(old, PortionDecision.parse(kept));
    expect(after.portions?.source).toEqual({ servings: 2 });
    expect(after.servingsNotInSource).toBeUndefined();
  });

  it("holder på midten av kildens intervall når den gir en vanlig porsjon", () => {
    // Midten av 4–6 er 5: 2400 / 5 = 480 kcal. Midten av 1–3 er 2: 1200 kcal, og 3 gir 800.
    const between = (min: number, max: number) => dinner((min + max) / 2, { range: { min, max } });
    expect(check(between(4, 6), { servings: 5 })).toBeNull();
    expect(check(between(4, 6), { servings: 4 })).toContain("Behold kildens antall (5)");
    expect(check(between(1, 3), { servings: 3 })).toBeNull();
    expect(check(between(1, 3), { servings: 4 })).toContain("være 3");
  });

  it("holder på kildens antall når energien ikke er kjent", () => {
    expect(check(dinner(2), { servings: 2 }, null)).toBeNull();
    expect(check(dinner(2), { servings: 4 }, null)).toContain("For lite av energien");
  });
});
