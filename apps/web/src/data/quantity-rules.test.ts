import { describe, expect, it } from "vitest";
import { findTextAmounts } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import priceBasis from "../../../../docs/scoring/fasit/grunnlag/prisrader.json";
import priceSelection from "../../../../packages/public-data/src/kassalapp/fixtures/kassalapp-price-selection.json";
import { practicalLinesOf } from "@/lib/practical-quantities";
import { quantityReport } from "@/lib/quantity-report";
import { recipeViews } from "@/lib/recipe-data.fixtures";
import { loadPipelineReference } from "./published-recipes";
import { ingredientRules, recipeRules } from "./quantity-rules";

/* Verdiene i data/quantities/ (#998). Formatet valideres når filene lastes. Her kontrolleres de mot oppskriftene,
   ingrediensene og prisradene, og motoren prøves på alle publiserte oppskrifter. */

const ingredientIds = new Set(
  [...matvaretabellenImport.ingredients, ...loadPipelineReference().ingredientDrafts].map(
    ({ id }) => id,
  ),
);
const viewById = new Map(recipeViews.map((view) => [view.id, view]));
const textsOf = (view: (typeof recipeViews)[number]) => [
  ...view.ingredients.flatMap(({ note, calculationNote }) => [note ?? "", calculationNote ?? ""]),
  ...view.instructions,
];

describe("data/quantities/ingredients.json", () => {
  it("gjelder ingredienser som finnes", () => {
    expect(Object.keys(ingredientRules).filter((id) => !ingredientIds.has(id))).toEqual([]);
  });

  it("oppgir samme vekt som prisraden for samme strekkode", () => {
    const priceRows: { ean?: string | null; packageWeight?: number | null }[] = [
      ...priceSelection,
      ...priceBasis.snapshots,
    ];
    const conflicts = Object.values(ingredientRules).flatMap(({ name, packs = [] }) =>
      packs.flatMap(({ ean, netGrams, netMl, drainedGrams }) =>
        priceRows
          .filter((row) => ean !== undefined && row.ean === ean && row.packageWeight != null)
          // Prisraden bruker avrent vekt når den er kjent, ellers nettovekten.
          .filter(
            ({ packageWeight }) =>
              ![netGrams, netMl, drainedGrams].some(
                (weight) => weight !== undefined && Math.abs(weight - packageWeight!) < 1,
              ),
          )
          .map(({ packageWeight }) => `${name} ${ean}: ${netGrams ?? netMl} mot ${packageWeight}`),
      ),
    );
    expect(conflicts).toEqual([]);
  });
});

describe("data/quantities/recipes.json", () => {
  it("gjelder oppskrifter, ingredienser og tekster som finnes", () => {
    const missing = Object.entries(recipeRules).flatMap(([id, rule]) => {
      const view = viewById.get(id);
      if (!view) return [`${rule.title}: oppskriften finnes ikke`];
      const ids = new Set(view.ingredients.map(({ ingredientId }) => ingredientId));
      return [
        ...[...Object.keys(rule.lines ?? {}), ...(rule.keepRatio ?? []).flat()]
          .filter((ingredientId) => !ids.has(ingredientId))
          .map((ingredientId) => `${rule.title}: ${ingredientId} er ikke i oppskriften`),
        ...(rule.fixedAmounts ?? [])
          .filter((excerpt) => !textsOf(view).some((text) => text.includes(excerpt)))
          .map((excerpt) => `${rule.title}: «${excerpt}» står ikke i notater eller steg`),
      ];
    });
    expect(missing).toEqual([]);
  });
});

describe("alle publiserte oppskrifter", () => {
  it("har bare tall i notater og steg som motoren vet om skal følge porsjonene", () => {
    const unknown = recipeViews.flatMap((view) => {
      const context = { lines: practicalLinesOf(view), fixedAmounts: view.fixedAmounts };
      const unknownIn = (text: string, ownLine?: number) =>
        findTextAmounts(text, { ...context, ...(ownLine === undefined ? {} : { ownLine }) })
          .filter(({ role }) => role === "unknown")
          .map((amount) => `${view.title}: «${amount.text}» i «${text}»`);
      return [
        ...view.ingredients.flatMap(({ note, calculationNote }, index) =>
          [note, calculationNote].flatMap((text) => (text ? unknownIn(text, index) : [])),
        ),
        ...view.instructions.flatMap((text) => unknownIn(text)),
      ];
    });
    // Rett teksten så tallet får en enhet, eller før utdraget i `fixedAmounts` når det skal stå fast.
    expect(unknown).toEqual([]);
  });

  it("holder seg nær den nøyaktig skalerte retten ved alle porsjonstall", () => {
    const { lines, recipes } = quantityReport(recipeViews);
    expect(lines.length).toBeGreaterThan(1000);
    expect(lines.filter(({ shown }) => shown === "" || shown.startsWith("0 "))).toEqual([]);
    // Små retter til én eller to kan ikke alltid måles opp nøyaktig. Fra tre porsjoner skal hele retten stemme.
    const off = recipes.filter(({ servings, mass = 0 }) => servings >= 3 && Math.abs(mass) > 0.12);
    expect(off).toEqual([]);
    const mean = lines.reduce((sum, { deviation }) => sum + deviation, 0) / lines.length;
    expect(Math.abs(mean)).toBeLessThan(0.02);
  });
});
