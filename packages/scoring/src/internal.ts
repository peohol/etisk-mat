import {
  Score,
  type ScoreBasis,
  type ScoreDimension,
  type ScoreExplanation,
  type SubjectType,
} from "@etisk-mat/domain";
import { EXAMPLE_COMPUTED_AT } from "./versions";

export interface ExampleScoreArgs {
  subjectType: SubjectType;
  subjectId: string;
  dimension: ScoreDimension;
  value: number;
  confidence: number;
  formulaVersion: string;
  summary: string;
  basis?: ScoreBasis;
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
  };

  return Score.parse({
    subjectType: args.subjectType,
    subjectId: args.subjectId,
    dimension: args.dimension,
    basis: args.basis ?? "unspecified",
    value: args.value,
    confidence: args.confidence,
    formulaVersion: args.formulaVersion,
    computedAt: args.computedAt ?? EXAMPLE_COMPUTED_AT,
    explanation,
    isExampleData: true,
  });
}
