import { z } from "zod";
import { Confidence, Id, IsoDateTime, SubjectType } from "./common";

/**
 * Alle skåringsdimensjoner plattformen planlegger.
 * Nytelse/hedonisme er bevisst FJERNET (ADR 0036): smak er subjektivt og skal dekkes av
 * fremtidige brukervurderinger, ikke en beregnet skår.
 * Tilgjengelighet er FJERNET (ADR 0089): vi har ikke data på den og forventer ikke å få det.
 */
export const ScoreDimension = z.enum(["health", "environment", "welfare", "ethics", "price"]);
export type ScoreDimension = z.infer<typeof ScoreDimension>;

/** Norsk bokmål-etiketter for visning. Brukerrettet tekst skal være på bokmål. */
export const SCORE_DIMENSION_LABELS_NB: Record<ScoreDimension, string> = {
  health: "Helse",
  environment: "Miljø",
  welfare: "Dyrevelferd",
  ethics: "Etikk",
  price: "Pris",
};

/** Skala for skårverdier. Høyere verdi = bedre langs dimensjonen. */
export const SCORE_MIN = 0;
export const SCORE_MAX = 100;

/**
 * Beregningsgrunnlag for en skår (scope). Avgjør hvordan verdien skal tolkes
 * og er nødvendig for å kunne sammenligne og aggregere riktig.
 */
export const ScoreBasis = z.enum(["per_serving", "per_100g", "total", "unspecified"]);
export type ScoreBasis = z.infer<typeof ScoreBasis>;

/**
 * Et enkelt bidrag i forklaringen av en skår.
 * `contribution` er fortegnsbærende og kan trekke skåren opp eller ned.
 */
export const ScoreFactor = z.object({
  label: z.string().min(1),
  contribution: z.number(),
  /**
   * Delskårens egen verdi i [0, 100] (høyere = bedre langs dimensjonen), uavhengig av vekt og
   * re-normalisering. Brukes til å gi en muntlig beskrivelse av delskåren i «Hvorfor?»-forklaringen.
   * Utelatt for delskårer uten datagrunnlag.
   */
  value: z.number().min(0).max(100).optional(),
  weight: z.number().min(0).max(1).optional(),
  /** Delen teller med i skåren, men med en lånt verdi. `value` er da utelatt, og skal ikke leses som manglende. */
  borrowed: z.literal(true).optional(),
  /** `value` gjelder bare den animalske delen av en sammensatt vare. `weight` og `contribution` gjelder hele varen. */
  animalPartOnly: z.literal(true).optional(),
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
  /** Korte merknader leseren ser rett under skåren, f.eks. at en delskår er lånt (#756). */
  notices: z.array(z.string().min(1)).optional(),
});
export type ScoreExplanation = z.infer<typeof ScoreExplanation>;

export const Score = z.object({
  /** Hva skåren gjelder for (ingrediens eller oppskrift). */
  subjectType: SubjectType,
  subjectId: Id,
  dimension: ScoreDimension,
  /** Beregningsgrunnlag/scope, slik at verdien kan tolkes og aggregeres riktig. */
  basis: ScoreBasis.default("unspecified"),
  /** Normalisert verdi i [0, 100]. */
  value: z.number().min(SCORE_MIN).max(SCORE_MAX),
  confidence: Confidence,
  /** Versjon av formelen som produserte skåren, f.eks. "health@0.1.0-placeholder". */
  formulaVersion: z.string().min(1),
  /** Versjon/snapshot av underliggende data formelen brukte (for reproduserbarhet). */
  dataVersion: z.string().min(1).optional(),
  computedAt: IsoDateTime,
  explanation: ScoreExplanation,
  /** Markerer at skåren er eksempel-/placeholderdata og ikke en reell vurdering. */
  isExampleData: z.boolean().default(false),
});
export type Score = z.infer<typeof Score>;
