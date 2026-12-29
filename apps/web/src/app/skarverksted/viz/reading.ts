import {
  confInfo,
  dimLabel,
  displayedScoreValue,
  scoreState,
  type ScoreState,
} from "@etisk-mat/ui";
import type { Score, ScoreDimension } from "@etisk-mat/domain";
import type { QualityDesign } from "../settings";
import { scoreColors, type ScoreColors } from "./colors";
import type { Design } from "./design";

/* Det som leses ut av en skår før den tegnes. Verdier, nivåer og grenser kommer fra `score-logic`, som i resten av appen. */

const SCALE = Array.from({ length: 101 }, (_, value) => value);
const bandAt = (value: number) => scoreState({ value, confidence: 1 } as Score);

/** Verdiene der nivået skifter, lest ut av regelen selv, så de aldri kan bli forskjellige. */
export const BAND_STARTS = SCALE.filter(
  (value) => value > 0 && bandAt(value).band !== bandAt(value - 1).band,
);
/** Nivåene fra lavest til høyest, med navn og hvor de begynner og slutter. */
export const BANDS = [0, ...BAND_STARTS].map((from, index) => ({
  from,
  to: BAND_STARTS[index] ?? 100,
  label: bandAt(from).bandLabel,
}));

/** 0 er foreløpig, 3 er sterkt. De samme trinnene som i dag. */
export type Basis = 0 | 1 | 2 | 3;
const BASIS_LABELS = [
  "Svært svakt grunnlag",
  "Svakt grunnlag",
  "Moderat grunnlag",
  "Sterkt grunnlag",
] as const;
const FLAGGED_BELOW = { none: 0, prelim: 1, low: 2, all: 4 } as const;

export interface Reading {
  dimension: ScoreDimension;
  label: string;
  state: ScoreState;
  /** Tallet slik det vises. Grafikken bruker det samme, så tall og grafikk aldri er uenige. */
  value: number | null;
  colors: ScoreColors;
  basis: Basis;
  basisLabel: string;
  /** Om det svake grunnlaget skal vises her. */
  flagged: boolean;
  spoken: string;
}

export function basisLabel(confidence: number | undefined, words: QualityDesign["words"]): string {
  const { level, label } = confInfo(confidence);
  return words === "today" ? label : BASIS_LABELS[level];
}

export function readScore(
  dimension: ScoreDimension,
  score: Pick<Score, "value" | "confidence"> | undefined,
  { color, quality, surface }: Design,
  label = dimLabel(dimension),
): Reading {
  const state = scoreState(score as Score | undefined);
  const value = displayedScoreValue(state);
  const basis = confInfo(score?.confidence).level;
  const words = basisLabel(score?.confidence, quality.words);
  const limit = surface === "card" || surface === "list" ? quality.overview : quality.page;
  return {
    dimension,
    label,
    state,
    value,
    colors: scoreColors(state, color),
    basis,
    basisLabel: words,
    flagged: value !== null && basis < FLAGGED_BELOW[limit],
    spoken:
      value === null
        ? `${label}: ikke vurdert`
        : `${label}: ${state.bandLabel.toLowerCase()}, omtrent ${value} av 100. ${words}.`,
  };
}
