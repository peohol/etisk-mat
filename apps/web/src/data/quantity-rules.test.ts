import { describe, expect, it } from "vitest";
import { findTextAmounts, practicalQuantities } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { sourceRecords } from "@etisk-mat/sources";
import priceBasis from "../../../../docs/scoring/fasit/grunnlag/prisrader.json";
import priceSelection from "../../../../packages/public-data/src/kassalapp/fixtures/kassalapp-price-selection.json";
import { practicalLinesOf } from "@/lib/practical-quantities";
import { quantityReport } from "@/lib/quantity-report";
import { recipeViews } from "@/lib/recipe-data.fixtures";
import { loadPipelineReference } from "./published-recipes";
import { ingredientRules, plannableDays, shouldCheckDate, recipeRules } from "./quantity-rules";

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

  it("henter holdbarheten fra en kilde som er godkjent for den", () => {
    const approved = new Set(
      sourceRecords.flatMap(({ id, approvalStatus, allowedForDimensions }) =>
        approvalStatus === "approved" && allowedForDimensions.includes("shelf_life") ? [id] : [],
      ),
    );
    const wrong = Object.values(ingredientRules).flatMap(({ name, keeps }) =>
      keeps && !approved.has(keeps.source) ? [name] : [],
    );
    expect(wrong).toEqual([]);
  });

  it("planlegger etter det laveste tallet, og bare når det gjelder fra åpning og er sikkert nok", () => {
    const keeps = {
      days: { low: 3, high: 5 },
      from: "opened",
      about: "quality",
      source: "kilde",
      sourceRef: "tabell 1",
      readAt: "2027-01-01",
      confidence: 0.5,
    } as const;
    expect(plannableDays(keeps)).toBe(3);
    expect(plannableDays({ ...keeps, confidence: 0.4 })).toBeUndefined();
    // Bruker vi et usikkert tall, skal brukeren sjekke datoen. Brukes det ikke, er det ikke noe å sjekke.
    expect([0.4, 0.5, 0.6].map((confidence) => shouldCheckDate({ ...keeps, confidence }))).toEqual([
      false,
      true,
      false,
    ]);
    expect(plannableDays({ ...keeps, from: "bought" })).toBeUndefined();
    expect(plannableDays(undefined)).toBeUndefined();
  });

  it("oppgir samme vekt som prisraden for samme strekkode", () => {
    const priceRows: {
      ean?: string | null;
      packageWeight?: number | null;
      packageUnit?: string | null;
    }[] = [...priceSelection, ...priceBasis.snapshots];
    const conflicts = Object.values(ingredientRules).flatMap(({ name, packs = [] }) =>
      packs.flatMap(({ ean, netGrams, netMl, drainedGrams }) =>
        priceRows
          .filter((row) => ean !== undefined && row.ean === ean && row.packageWeight != null)
          // Prisraden bruker avrent vekt når den er kjent, ellers nettovekten.
          .map((row) => ({
            packageWeight:
              row.packageWeight! * (/^(?:kg|l)$/iu.test(row.packageUnit ?? "") ? 1000 : 1),
          }))
          .filter(
            ({ packageWeight }) =>
              ![netGrams, netMl, drainedGrams].some(
                (weight) => weight !== undefined && Math.abs(weight - packageWeight) < 1,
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
    // Ingen mengde har flere siffer enn man kan lese av på en vekt eller i en skje: «78,866666 ml».
    const readable = (value: number) =>
      Math.abs(value * 24 - Math.round(value * 24)) < 1e-6 ||
      value === Number(value.toPrecision(3));
    const unreadable = recipeViews.flatMap((view) =>
      [1, 2, 3, 5, 7].flatMap((servings) =>
        practicalQuantities(practicalLinesOf(view), servings / view.servings).flatMap(
          (chosen, index) =>
            view.ingredients[index]!.estimateBasis === undefined &&
            chosen &&
            [chosen.quantity, chosen.quantityMin ?? 0].some((value) => !readable(value))
              ? [`${view.title}: ${chosen.quantity} ${chosen.unit}`]
              : [],
        ),
      ),
    );
    expect(unreadable).toEqual([]);
    const off = recipes.filter(({ servings, mass = 0 }) => servings >= 3 && Math.abs(mass) > 0.12);
    expect(off).toEqual([]);
    const mean = lines.reduce((sum, { deviation }) => sum + deviation, 0) / lines.length;
    expect(Math.abs(mean)).toBeLessThan(0.02);
  });
});
