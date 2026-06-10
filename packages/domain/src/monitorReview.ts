import { z } from "zod";
import { Confidence, SubjectType } from "./common";

/**
 * Resultatet fra monitor-agenten: en periodisk revisjon av en EKSISTERENDE ingrediens-/oppskrifts-
 * vurdering mot nyere kunnskap. Ikke-forhandlelig guardrail fra agentarkitekturen: monitoren
 * oppdaterer ALDRI skårer direkte – den oppretter kun en review-kandidat med diff, som må gjennom
 * den vanlige kjeden (fagvurdering → skeptiker → publiserings-gate) før noe endres.
 */

/** Antatt påvirkning på gjeldende skår hvis funnene tas til følge. */
export const ScoreImpact = z.enum(["none", "low", "medium", "high"]);
export type ScoreImpact = z.infer<typeof ScoreImpact>;

/** En ny kilde/funn som monitoren mener bør vurderes. */
export const MonitorFinding = z.object({
  /** Kort beskrivelse av kilden/funnet (norsk bokmål). */
  description: z.string().min(1),
  /** URL til kilden, hvis tilgjengelig. */
  url: z.string().url().optional(),
  /** Hvorfor funnet er relevant for gjeldende vurdering. */
  relevance: z.string().min(1),
});
export type MonitorFinding = z.infer<typeof MonitorFinding>;

export const MonitorReview = z
  .object({
    subjectType: SubjectType,
    /** Bør vurderingen revideres? */
    shouldReview: z.boolean(),
    /** Hva som utløste anbefalingen (nytt kostråd, ny oversikt, myndighetsendring, tidsfrist …). */
    triggerReason: z.string().min(1),
    /** Nye kilder/funn som bør vurderes. */
    newFindings: z.array(MonitorFinding).default([]),
    /** Antatt påvirkning på gjeldende skår. */
    likelyScoreImpact: ScoreImpact,
    /** Oppsummering av forskjellen mellom gjeldende vurdering og ny kunnskap. */
    diffSummary: z.string().min(1),
    /** Anbefalt neste steg (f.eks. «kjør ny fagvurdering for miljødimensjonen»). */
    recommendedNextStep: z.string().min(1),
    /** Monitorens confidence for anbefalingen. */
    confidence: Confidence,
  })
  .refine((r) => r.shouldReview || r.likelyScoreImpact === "none", {
    message:
      "shouldReview=false krever likelyScoreImpact 'none' – antatt skårpåvirkning uten anbefalt review er inkonsistent.",
    path: ["likelyScoreImpact"],
  })
  .refine((r) => !r.shouldReview || r.newFindings.length > 0 || r.triggerReason.length > 0, {
    message: "shouldReview=true må være begrunnet (triggerReason og helst newFindings).",
    path: ["shouldReview"],
  });
export type MonitorReview = z.infer<typeof MonitorReview>;

/**
 * Bygger et `MonitorReview`-skjema bundet til et FORVENTET subjekt (samme mønster som
 * `explanationSchemaFor`): et ellers gyldig svar for feil subjekttype avvises på validering.
 */
export function monitorReviewSchemaFor(expectedSubjectType: SubjectType) {
  return MonitorReview.refine((r) => r.subjectType === expectedSubjectType, {
    message: `subjectType må være '${expectedSubjectType}' (revisjonen ble bestilt for dette subjektet).`,
    path: ["subjectType"],
  });
}
