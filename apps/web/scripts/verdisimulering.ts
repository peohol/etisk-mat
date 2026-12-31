// Simulering av sorteringen «Mest for pengene» på rettene på nettstedet (docs/scoring/value-for-money-1.0.0.md).
//   pnpm verdi:simuler                         rapporten på skjermen
//   pnpm verdi:simuler --ut rapport.md         rapporten til fil
//   pnpm verdi:simuler --etikk 0.75 --p50 30 --k 2   andre parametere enn de valgte
//   pnpm verdi:simuler --alle                  også retter som ikke er på nettstedet
import { writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { VALUE_FOR_MONEY_PARAMETERS } from "@etisk-mat/scoring";
import {
  committedRecipeView,
  committedSiteViews,
  corpus,
  pricesExportedAt,
} from "../src/lib/committed-basis";
import { valueForMoneyReport, type SimulatedRecipe } from "../src/lib/value-for-money-simulation";

const { values } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== "--"),
  options: {
    ut: { type: "string" },
    etikk: { type: "string" },
    p50: { type: "string" },
    k: { type: "string" },
    alle: { type: "boolean", default: false },
  },
});
const parameter = (given: string | undefined, standard: number): number => {
  const parsed = given === undefined ? standard : Number(given);
  if (!(parsed > 0)) throw new Error(`Ugyldig tall: ${given}`);
  return parsed;
};

const views = values.alle ? corpus.map(committedRecipeView) : committedSiteViews();
const left: string[] = [];
const recipes = views.flatMap((view): SimulatedRecipe[] => {
  const score = (dimension: string) =>
    view.scores.find((candidate) => candidate.dimension === dimension);
  const [ethics, health, nok] = [score("ethics"), score("health"), view.comparablePriceNok];
  if (ethics === undefined || health === undefined || nok === undefined) {
    left.push(view.title);
    return [];
  }
  return [
    {
      title: view.title,
      nok,
      nokLow: view.priceRangeLowNok ?? nok,
      nokHigh: view.priceRangeHighNok ?? nok,
      ethics: ethics.value,
      confidence: ethics.confidence,
      health: health.value,
      kcal: view.energyPerServingKcal,
      diet: view.diet,
      servingsUncertain: view.servingsEstimated || view.servingsRange !== undefined,
      categories: view.categories,
    },
  ];
});

const report = valueForMoneyReport(recipes, {
  source: `${values.alle ? "alle oppskriftene i repoet" : "rettene på nettstedet"}, med prisene fra ${pricesExportedAt.slice(0, 10)}.${
    left.length > 0 ? ` Uten pris eller skår, og derfor ikke med: ${left.join(", ")}.` : ""
  }`,
  chosen: {
    ethicsWeight: parameter(values.etikk, VALUE_FOR_MONEY_PARAMETERS.ethicsWeight),
    midpointNok: parameter(values.p50, VALUE_FOR_MONEY_PARAMETERS.midpointNok),
    steepness: parameter(values.k, VALUE_FOR_MONEY_PARAMETERS.steepness),
  },
});
if (values.ut === undefined) console.log(report);
else writeFileSync(path.resolve(process.env.INIT_CWD ?? process.cwd(), values.ut), report);
