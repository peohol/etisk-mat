import { describe, expect, it } from "vitest";
import { withServings } from "@etisk-mat/domain";
import { committedSiteRecipes } from "@/lib/committed-basis";
import { corrected, energyNormalizedServings } from "@/lib/portion-models";

describe("lik energi i alle rettene", () => {
  it("gir antallet nærmest referansen, og regner det hver person får uansett, for seg", () => {
    // 1200 / 3 + 200 = 600 er akkurat referansen.
    const middag = { low: 400, reference: 600, high: 800 };
    expect(energyNormalizedServings({ sharedKcal: 1200, perPersonKcal: 200 }, middag)).toBe(3);
  });
});

describe("rettede og omdelte oppskrifter", () => {
  const recipes = committedSiteRecipes();
  const withPerPerson = recipes.find(({ ingredients }) =>
    ingredients.some(({ gramPerServing }) => gramPerServing !== undefined),
  )!;

  it("lar mengden per person følge antallet, og resten stå", () => {
    const doubled = withServings(withPerPerson, withPerPerson.servings * 2);
    doubled.ingredients.forEach((line, index) => {
      const before = withPerPerson.ingredients[index]!;
      expect(line.canonicalQuantity ?? 0).toBeCloseTo(
        (before.canonicalQuantity ?? 0) * (before.gramPerServing === undefined ? 1 : 2),
      );
    });
  });

  it("retter bare linjen som er nevnt, og sletter etter plassen i den opprinnelige lista", () => {
    const recipe = recipes[0]!;
    const fixed = corrected(recipe, [
      { type: "remove", line: 0 },
      { type: "grams", line: 1, value: 123 },
    ]);
    expect(fixed.ingredients).toHaveLength(recipe.ingredients.length - 1);
    expect(fixed.ingredients[0]).toMatchObject({
      ingredientId: recipe.ingredients[1]!.ingredientId,
      canonicalQuantity: 123,
    });
    expect(fixed.ingredients.slice(1)).toEqual(recipe.ingredients.slice(2));
    expect(() => corrected(recipe, [{ type: "remove", line: 999 }])).toThrow("999");
  });
});
