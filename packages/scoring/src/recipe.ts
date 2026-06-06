import type { Score } from "@etisk-mat/domain";
import { FORMULA_VERSIONS } from "./versions";
import { makeExampleScore } from "./internal";
import type { RecipeScoringInput } from "./types";

/**
 * Beregner oppskriftsnivåskårer.
 *
 * PRINSIPP (ikke-forhandlelig): Oppskriftsskår skal beregnes fra UNDERLIGGENDE
 * data – mengder i kanoniske enheter, nærings-/miljøtall per gram og bevis –
 * og IKKE som et naivt gjennomsnitt av ferdige ingrediensskårer. Derfor tar
 * funksjonen inn `RecipeScoringInput` (grunndata), ikke en liste med Score.
 *
 * TODO(recipe-aggregate): Implementer reell aggregering, f.eks.:
 *  - helse: summér næringsstoffer vektet etter canonicalQuantity, normalisér per porsjon
 *  - miljø: summér utslipp (kg CO2e) per ingrediens vektet etter masse
 *  - confidence: utled fra dekning og kvalitet på underliggende bevis
 *
 * v1: returnerer tydelig merkede eksempel-skårer. Antall ingredienser brukes
 * kun som en triviell, ikke-meningsbærende markør for at grunndata er lest.
 */
export function scoreRecipe(input: RecipeScoringInput): Score[] {
  const ingredientCount = input.ingredients.length;
  const coverageNote = `Placeholder basert kun på ${ingredientCount} ingrediens(er) – ingen reell aggregering.`;

  const dimensions = [
    { dimension: "health" as const, value: 58 },
    { dimension: "environment" as const, value: 54 },
    { dimension: "welfare" as const, value: 64 },
    { dimension: "ethics" as const, value: 61 },
    { dimension: "hedonism" as const, value: 69 },
  ];

  return dimensions.map((d) =>
    makeExampleScore({
      subjectType: "recipe",
      subjectId: input.recipe.id,
      dimension: d.dimension,
      // Reell aggregering ville typisk vært per porsjon; placeholder lar basis stå uspesifisert.
      basis: "unspecified",
      value: d.value,
      confidence: 0.1,
      formulaVersion: FORMULA_VERSIONS.recipeAggregate,
      summary: `Foreløpig eksempel-skår for ${d.dimension} på oppskriftsnivå.`,
      caveats: [coverageNote, "Aggregering fra underliggende data er ikke implementert."],
    }),
  );
}
