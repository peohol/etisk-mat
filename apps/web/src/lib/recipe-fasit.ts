import {
  Recipe,
  allowedDeviation,
  isFasitMissing,
  isWithinTolerance,
  stableJson,
  type FasitCompletenessValue,
  type FasitExpected,
  type FasitKnownDeviation,
  type FasitSiteRecipe,
  type FasitTolerance,
  type FasitValueKey,
  type RecipeFasit,
  type RecipeIngredient,
} from "@etisk-mat/domain";
import { ENVIRONMENT_UNITS, type EnvironmentUnit } from "@etisk-mat/scoring";
import type { IngredientContribution, RecipeView } from "@/lib/recipe-data";

/**
 * Sammenligner appens vanlige oppskriftsberegning (`pipelineRecipeView`) med en uavhengig fasit
 * (issue #603, `RecipeFasit` i packages/domain). Ren logikk uten filsystem; testene leser fasitfilene.
 */

/** Ett avvik mellom appen og fasiten, med hvor det er og en lesbar forklaring. */
export interface FasitDeviation {
  /** «Linje 3 (ing-mvt-dill, 1 ss): gram» eller «Per porsjon: kcal». */
  where: string;
  message: string;
}

/** Resultatet av en sammenligning. */
export interface FasitComparison {
  /** Avvik som skal stoppe testen: appen regner annerledes enn fasiten uten en åpen sak. */
  deviations: FasitDeviation[];
  /** Kjente avvik med åpen sak (`knownDeviation`): appen avviker fortsatt, som forventet. */
  known: FasitDeviation[];
}

/**
 * Kr per porsjon vises avrundet til 0,1 kr (`pipelineRecipeView`). Avrundingen er ikke et
 * regnefeil, så toleransen for disse tallene er minst et halvt avrundingstrinn.
 */
export const PER_SERVING_DISPLAY_ROUNDING: Partial<Record<FasitValueKey, number>> = {
  nok: 0.05,
  nok_low: 0.05,
  nok_high: 0.05,
};

const ENVIRONMENT_KEYS: ReadonlySet<string> = new Set(ENVIRONMENT_UNITS);

/** Bygger oppskriften testen regner på: korpusets metadata med fasitens låste porsjoner og linjer. */
export function fasitRecipe(base: Recipe, fasit: RecipeFasit): Recipe {
  return Recipe.parse({
    ...base,
    servings: fasit.servings,
    ingredients: fasit.lines.map((l) => l.line),
  });
}

function formatNumber(n: number): string {
  return String(Number(n.toPrecision(4))).replace(".", ",");
}

function lineLabel(index: number, line: RecipeIngredient): string {
  const amount =
    line.displayQuantity !== undefined
      ? `${formatNumber(line.displayQuantity)} ${line.countedUnit ?? line.displayUnit ?? ""}`.trim()
      : "uten mengde";
  return `Linje ${index + 1} (${line.ingredientId}, ${amount})`;
}

function rawDeviation(
  where: string,
  expected: FasitExpected,
  actual: number | undefined,
  defaultTolerance: FasitTolerance,
  minimumAbsolute = 0,
): FasitDeviation | undefined {
  if (isFasitMissing(expected)) {
    return actual === undefined
      ? undefined
      : {
          where,
          message: `appen viser ${formatNumber(actual)}, men fasiten sier «mangler» (${expected.reason})`,
        };
  }
  if (actual === undefined) {
    return {
      where,
      message: `appen viser «mangler», men fasiten er ${formatNumber(expected.value)} (${expected.source})`,
    };
  }
  const base = expected.tolerance ?? defaultTolerance;
  const tolerance: FasitTolerance = {
    ...base,
    absolute: Math.max(base.absolute ?? 0, minimumAbsolute),
  };
  if (isWithinTolerance(expected.value, actual, tolerance)) return undefined;
  return {
    where,
    message:
      `fasit ${formatNumber(expected.value)}, appen ${formatNumber(actual)} ` +
      `(avvik ${formatNumber(actual - expected.value)}, tillatt ±${formatNumber(allowedDeviation(expected.value, tolerance))}). ` +
      `Fasitens utregning: ${expected.calculation}`,
  };
}

/**
 * Sorterer et (eventuelt) avvik: uten `knownDeviation` er avviket en feil; med `knownDeviation` er det
 * forventet, og det er tvert imot en feil om appen nå regner som fasiten (saken er løst, markøren skal bort).
 */
function classify(
  result: FasitComparison,
  where: string,
  deviation: FasitDeviation | undefined,
  knownDeviation: FasitKnownDeviation | undefined,
): void {
  if (knownDeviation === undefined) {
    if (deviation) result.deviations.push(deviation);
    return;
  }
  if (deviation) {
    result.known.push({
      where,
      message: `kjent avvik (${knownDeviation.issue}): ${deviation.message}`,
    });
    return;
  }
  result.deviations.push({
    where,
    message:
      `fasiten har et kjent avvik (${knownDeviation.issue}), men appen regner nå som fasiten. ` +
      "Fjern «knownDeviation» fra fasitfila og sjekk om saken kan lukkes.",
  });
}

function compareValue(
  result: FasitComparison,
  where: string,
  expected: FasitExpected,
  actual: number | undefined,
  defaultTolerance: FasitTolerance,
  minimumAbsolute = 0,
): void {
  classify(
    result,
    where,
    rawDeviation(where, expected, actual, defaultTolerance, minimumAbsolute),
    expected.knownDeviation,
  );
}

function completenessOf(value: FasitCompletenessValue): {
  complete: boolean;
  knownDeviation?: FasitKnownDeviation;
} {
  return typeof value === "boolean" ? { complete: value } : value;
}

/** Linjens bidrag til hele oppskriften for en nøkkel, slik appen regner det. */
function lineValue(c: IngredientContribution, key: FasitValueKey): number | undefined {
  if (key === "nok") return c.priceCentralNok;
  if (key === "nok_low") return c.priceLowNok;
  if (key === "nok_high") return c.priceHighNok;
  if (ENVIRONMENT_KEYS.has(key)) return c.environment[key as EnvironmentUnit];
  return c.nutrients[key as keyof IngredientContribution["nutrients"]];
}

/** Per-porsjon-tallet appen viser for en nøkkel (`undefined` = vises som «mangler»). */
function perServingValue(view: RecipeView, key: FasitValueKey): number | undefined {
  if (key === "nok") return view.pricePerServingNok;
  if (key === "nok_low") return view.priceRangeLowNok;
  if (key === "nok_high") return view.priceRangeHighNok;
  if (ENVIRONMENT_KEYS.has(key))
    return view.environmentRows?.find((r) => r.unit === key)?.amountPerServing;
  return view.nutritionRows?.find((r) => r.sourceUnit === key)?.amountPerServing;
}

/** Sammenligner appens visning av oppskriften med fasiten. Ingen `deviations` = appen regner som fasiten. */
export function compareWithFasit(view: RecipeView, fasit: RecipeFasit): FasitComparison {
  const result: FasitComparison = { deviations: [], known: [] };

  if (view.ingredientContributions.length !== fasit.lines.length) {
    result.deviations.push({
      where: "Oppskriften",
      message: `appen har ${view.ingredientContributions.length} linjer, fasiten ${fasit.lines.length}`,
    });
    return result;
  }

  fasit.lines.forEach((fasitLine, i) => {
    const label = lineLabel(i, fasitLine.line);
    const contribution = view.ingredientContributions[i]!;
    compareValue(result, `${label}: gram`, fasitLine.grams, contribution.grams, fasit.tolerance);
    for (const [key, expected] of Object.entries(fasitLine.values ?? {})) {
      const k = key as FasitValueKey;
      compareValue(
        result,
        `${label}: ${k}`,
        expected!,
        lineValue(contribution, k),
        fasit.tolerance,
      );
    }
  });

  for (const [key, expected] of Object.entries(fasit.perServing ?? {})) {
    const k = key as FasitValueKey;
    compareValue(
      result,
      `Per porsjon: ${k}`,
      expected!,
      perServingValue(view, k),
      fasit.tolerance,
      PER_SERVING_DISPLAY_ROUNDING[k],
    );
  }

  const actualCompleteness = {
    nutrition: view.nutritionComplete,
    environment: view.environmentComplete,
    price: view.priceComplete ?? false,
  };
  const dimensionName = { nutrition: "næring", environment: "klima/miljø", price: "pris" };
  for (const dim of ["nutrition", "environment", "price"] as const) {
    const value = fasit.completeness?.[dim];
    if (value === undefined) continue;
    const { complete, knownDeviation } = completenessOf(value);
    const where = `Fullstendighet: ${dimensionName[dim]}`;
    const deviation =
      complete === actualCompleteness[dim]
        ? undefined
        : {
            where,
            message: complete
              ? "fasiten har data for alle linjer, men appen merker tallet som delsum"
              : "fasiten mangler data for minst én linje, men appen viser tallet som fullstendig",
          };
    classify(result, where, deviation, knownDeviation);
  }
  return result;
}

/**
 * Felt på en linje som ikke er selve mengden eller varen: beskrivelser, og hva pipelinen vet om linjen.
 * Databasen lagrer ikke alle, og en oppskrift som ble gjort synlig før et felt ble lagret, mangler det til den
 * lagres på nytt (#924). Noen av dem kan likevel avgjøre vekten, så fasittesten regner også på nettstedets
 * egne linjer.
 */
const DESCRIPTIVE_LINE_FIELDS = [
  "note",
  "form",
  "condition",
  "section",
  "isGarnish",
  "gramPerServing",
  "sourceLines",
  "weightWithLiquid",
  "unspecifiedAccepted",
  "confirmedIngredientId",
] as const;

/** Linjen slik beregningen ser den. */
function calculationLine(line: RecipeIngredient): string {
  const relevant: Partial<RecipeIngredient> = { ...line };
  for (const field of DESCRIPTIVE_LINE_FIELDS) delete relevant[field];
  return stableJson(relevant);
}

/**
 * Sammenligner fasitens låste linjer og porsjoner med oppskriften leseren får (`FasitSiteRecipe`), med
 * ingrediens-id-ene gjort om til fil-id-er. Et avvik betyr at fasiten kontrollerer en annen oppskrift enn
 * den som vises (#649): regn fasiten på nytt med de gjeldende linjene.
 */
export function compareWithSiteRecipe(
  fasit: RecipeFasit,
  site: FasitSiteRecipe,
  toFileId: (id: string) => string,
): FasitDeviation[] {
  const deviations: FasitDeviation[] = [];
  if (fasit.servings !== site.servings) {
    deviations.push({
      where: "Porsjoner",
      message: `fasiten har ${fasit.servings}, nettstedet ${site.servings}`,
    });
  }
  const siteLines = site.ingredients.map((line) => ({
    ...line,
    ingredientId: toFileId(line.ingredientId),
  }));
  for (let i = 0; i < Math.max(fasit.lines.length, siteLines.length); i += 1) {
    const own = fasit.lines[i]?.line;
    const shown = siteLines[i];
    if (own === undefined) {
      deviations.push({
        where: lineLabel(i, shown!),
        message: "står på nettstedet, men ikke i fasiten",
      });
    } else if (shown === undefined) {
      deviations.push({
        where: lineLabel(i, own),
        message: "står i fasiten, men ikke på nettstedet",
      });
    } else if (calculationLine(own) !== calculationLine(shown)) {
      deviations.push({
        where: lineLabel(i, own),
        message: `nettstedet har ${calculationLine(shown)}, fasiten ${calculationLine(own)}`,
      });
    }
  }
  return deviations;
}

/** Avvikene som én lesbar tekst (til testfeil). */
export function formatDeviations(
  slug: string,
  deviations: readonly FasitDeviation[],
  heading = "Appen regner annerledes enn fasiten",
): string {
  return [
    `${heading} for «${slug}» (docs/scoring/fasit/${slug}.json):`,
    ...deviations.map((d) => `- ${d.where}: ${d.message}`),
  ].join("\n");
}
