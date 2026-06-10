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

/** Dimensjonene som vises på oppskriftskort. */
export const CARD_DIMENSIONS: ScoreDimension[] = [
  "health",
  "environment",
  "price",
  "ethics",
];

/** Dimensjonene som vises i full skårliste på detaljsiden (pris vises som faktatall, ikke skår). */
export const DETAIL_DIMENSIONS: ScoreDimension[] = [
  "health",
  "environment",
  "ethics",
  "welfare",
  "availability",
];

export function dimLabel(dimension: ScoreDimension): string {
  return SCORE_DIMENSION_LABELS_NB[dimension] ?? dimension;
}

/**
 * Naturlig-språk-forklaring per dimensjon, beregnet på vanlige brukere (ikke fagfolk).
 * `what` = hva vurderingen handler om; `how` = hvordan vi kommer fram til den, konseptuelt og uten
 * formler. Brukes i «Hvorfor denne vurderingen?» slik at både den enkle og den tekniske teksten er
 * forståelig.
 */
export interface DimensionExplainer {
  what: string;
  how: string;
}
export const DIMENSION_EXPLAINERS: Record<ScoreDimension, DimensionExplainer> = {
  health: {
    what: "hvor sunn maten er ut fra næringsinnholdet.",
    how: "Vi ser på næringsstoffer som teller positivt (som fiber og protein) og noen som bør holdes nede (som salt, sukker og mettet fett), og veier dem sammen. Jo mer vi vet om maten, jo sikrere blir vurderingen.",
  },
  environment: {
    what: "hvor stor belastning maten er for miljøet.",
    how: "Vi summerer miljøbelastningen for hver ingrediens – blant annet klimagassutslipp og hvor mye areal som trengs – og vekter dem etter hvor mye av hver ingrediens som er i retten. Mangler vi tall for noe, sier vi tydelig fra.",
  },
  welfare: {
    what: "hvor godt dyrene har hatt det.",
    how: "Gjelder bare mat fra dyr. Vi ser på forhold som helse, levemiljø, fôr og hvordan dyra håndteres og slaktes. Ved dårlig dokumentasjon er vi bevisst forsiktige og lar tvilen komme dyret til gode.",
  },
  ethics: {
    what: "en samlet etisk vurdering av helse, miljø og dyrevelferd.",
    how: "Vi setter sammen de tre vurderingene slik at én svært dårlig side trekker helheten tydelig ned – du kan ikke veie opp for alvorlig dårlig dyrevelferd med god helse. Alvorlige funn gir et eget varsel.",
  },
  price: {
    what: "omtrent hva retten koster.",
    how: "Vi summerer anslått pris for ingrediensene og deler på antall porsjoner.",
  },
  availability: {
    what: "hvor lett maten er å få tak i.",
    how: "Vi ser på sesong og tilgjengelighet i vanlige butikker.",
  },
};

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
