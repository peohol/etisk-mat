import { SCORE_DIMENSION_LABELS_NB } from "@etisk-mat/domain";
import type { Score, ScoreDimension } from "@etisk-mat/domain";

/* Etisk Mat — ærlig skår-logikk (band/confidence). Tro port av design/app/components.jsx,
   men konsumerer domenets `Score` direkte. Tall skal ikke virke mer presise enn de er. */

export type ScoreBand = "high" | "mid" | "low" | "prelim" | "missing";
export type ScoreKind = "scored" | "preliminary" | "unscored";

export interface ScoreState {
  kind: ScoreKind;
  band: ScoreBand;
  bandLabel: string;
  value?: number;
}

/** De fem dimensjonene som vises på oppskriftskort. */
export const CARD_DIMENSIONS: ScoreDimension[] = [
  "health",
  "environment",
  "price",
  "ethics",
  "hedonism",
];

/** Dimensjonene som vises i full skårliste på detaljsiden (pris vises som faktatall, ikke skår). */
export const DETAIL_DIMENSIONS: ScoreDimension[] = [
  "health",
  "environment",
  "ethics",
  "hedonism",
  "welfare",
  "availability",
];

export function dimLabel(dimension: ScoreDimension): string {
  return SCORE_DIMENSION_LABELS_NB[dimension] ?? dimension;
}

export function scoreState(score: Score | undefined): ScoreState {
  if (!score || score.value == null) {
    return { kind: "unscored", band: "missing", bandLabel: "Ikke vurdert" };
  }
  if (score.confidence < 0.2) {
    return { kind: "preliminary", band: "prelim", bandLabel: "Foreløpig", value: score.value };
  }
  if (score.value >= 65) return { kind: "scored", band: "high", bandLabel: "God", value: score.value };
  if (score.value >= 40)
    return { kind: "scored", band: "mid", bandLabel: "Middels", value: score.value };
  return { kind: "scored", band: "low", bandLabel: "Lav", value: score.value };
}

export interface ConfInfo {
  level: 0 | 1 | 2 | 3;
  label: string;
}

export function confInfo(confidence: number | null | undefined): ConfInfo {
  if (confidence == null || confidence <= 0) return { level: 0, label: "Ingen vurdering" };
  if (confidence < 0.2) return { level: 0, label: "Svært usikker" };
  if (confidence < 0.5) return { level: 1, label: "Lav sikkerhet" };
  if (confidence < 0.8) return { level: 2, label: "Moderat sikkerhet" };
  return { level: 3, label: "Sterk sikkerhet" };
}

export interface BandColor {
  soft: string;
  ink: string;
  solid: string;
}

/** Dempede bånd-farger (leire-rød → oker → salvie). Bevisst avdempet, ikke skarpe signalfarger. */
export const BAND_COLORS: Record<ScoreBand, BandColor> = {
  high: { soft: "#DEE8DA", ink: "#4C6F54", solid: "#7BA07F" },
  mid: { soft: "#F1E7CC", ink: "#8A6A26", solid: "#D2AC5A" },
  low: { soft: "#EFD9CD", ink: "#9B5236", solid: "#C26B4D" },
  prelim: { soft: "#EAE4D8", ink: "#857B68", solid: "#B6AC97" },
  missing: { soft: "transparent", ink: "var(--em-ink-3)", solid: "var(--em-line-strong)" },
};

export function bandColor(state: ScoreState): BandColor {
  return BAND_COLORS[state.band] ?? BAND_COLORS.missing;
}

/** Slå opp én skår etter dimensjon i en liste (oppskriftsskårer er en `Score[]`). */
export function scoreFor(
  scores: readonly Score[] | undefined,
  dimension: ScoreDimension,
): Score | undefined {
  return scores?.find((score) => score.dimension === dimension);
}
