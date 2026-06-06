import { z } from "zod";
import { Confidence, Id, IsoDateTime } from "./common";

/**
 * Alle skåringsdimensjoner plattformen planlegger.
 * Skåringsmodulen i v1 implementerer kun placeholder for et utvalg av disse.
 */
export const ScoreDimension = z.enum([
  "health",
  "environment",
  "welfare",
  "ethics",
  "price",
  "availability",
  "hedonism",
]);
export type ScoreDimension = z.infer<typeof ScoreDimension>;

/** Norsk bokmål-etiketter for visning. Brukerrettet tekst skal være på bokmål. */
export const SCORE_DIMENSION_LABELS_NB: Record<ScoreDimension, string> = {
  health: "Helse",
  environment: "Miljø",
  welfare: "Dyrevelferd",
  ethics: "Etikk",
  price: "Pris",
  availability: "Tilgjengelighet",
  hedonism: "Nytelse",
};

/** Skala for skårverdier. Høyere verdi = bedre langs dimensjonen. */
export const SCORE_MIN = 0;
export const SCORE_MAX = 100;

/**
 * Et enkelt bidrag i forklaringen av en skår.
 * `contribution` er fortegnsbærende og kan trekke skåren opp eller ned.
 */
export const ScoreFactor = z.object({
  label: z.string().min(1),
  contribution: z.number(),
  weight: z.number().min(0).max(1).optional(),
  evidenceIds: z.array(Id).default([]),
  note: z.string().optional(),
});
export type ScoreFactor = z.infer<typeof ScoreFactor>;

/**
 * Forklaring av hvordan en skår ble til.
 * Ikke-forhandlelig: alle skårer skal være forklarbare.
 */
export const ScoreExplanation = z.object({
  /** Kort oppsummering på norsk bokmål. */
  summary: z.string().min(1),
  factors: z.array(ScoreFactor).default([]),
  /** Alle EvidenceItem-id-er som ligger til grunn. */
  evidenceIds: z.array(Id).default([]),
  /** Forbehold og kjente svakheter. */
  caveats: z.array(z.string()).default([]),
  formulaVersion: z.string().min(1),
});
export type ScoreExplanation = z.infer<typeof ScoreExplanation>;

export const Score = z.object({
  dimension: ScoreDimension,
  /** Normalisert verdi i [0, 100]. */
  value: z.number().min(SCORE_MIN).max(SCORE_MAX),
  confidence: Confidence,
  /** Versjon av formelen som produserte skåren, f.eks. "health@0.1.0-placeholder". */
  formulaVersion: z.string().min(1),
  computedAt: IsoDateTime,
  explanation: ScoreExplanation,
  /** Markerer at skåren er eksempel-/placeholderdata og ikke en reell vurdering. */
  isExampleData: z.boolean().default(false),
});
export type Score = z.infer<typeof Score>;
