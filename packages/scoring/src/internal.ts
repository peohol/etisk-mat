import { Score, type ScoreDimension, type ScoreExplanation } from "@etisk-mat/domain";
import { EXAMPLE_COMPUTED_AT } from "./versions";

export interface ExampleScoreArgs {
  dimension: ScoreDimension;
  value: number;
  confidence: number;
  formulaVersion: string;
  summary: string;
  caveats?: string[];
  computedAt?: string;
}

/**
 * Bygger en gyldig, men tydelig merket EKSEMPEL-skår.
 * Output valideres mot domeneskjemaet (Score) før den returneres, slik at
 * placeholder-data følger nøyaktig samme kontrakt som ekte data.
 */
export function makeExampleScore(args: ExampleScoreArgs): Score {
  const explanation: ScoreExplanation = {
    summary: args.summary,
    factors: [],
    evidenceIds: [],
    caveats: [
      "Eksempeldata – ikke en reell vurdering.",
      "Formelen er en placeholder uten vitenskapelig grunnlag.",
      ...(args.caveats ?? []),
    ],
    formulaVersion: args.formulaVersion,
  };

  return Score.parse({
    dimension: args.dimension,
    value: args.value,
    confidence: args.confidence,
    formulaVersion: args.formulaVersion,
    computedAt: args.computedAt ?? EXAMPLE_COMPUTED_AT,
    explanation,
    isExampleData: true,
  });
}
