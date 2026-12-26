import { z } from "zod";
import { Confidence } from "./common";
import type { SkepticReviewStatus } from "./skepticReview";

/**
 * Publiserings-gate: en DETERMINISTISK guardrail som avgjør om en ingrediens/oppskrift kan publiseres.
 *
 * Bevisst ikke en KI-vurdering: publisering skal være forutsigbar, reproduserbar og kunne forklares.
 * Selve forklaringstekstene (kort + teknisk) genereres i et eget steg; her sjekker vi bare at de FINNES,
 * sammen med de ikke-forhandlelige kravene: kilde (provenance), ikke eksempeldata, confidence over
 * terskel, og ingen åpne røde flagg fra skeptiker-agenten.
 *
 * Confidence-terskelen kan slås AV per kall (`enforceConfidenceFloor: false`) for OPPSKRIFTER (ADR
 * 0093/0094): en levedyktig rett publiseres også med tynt grunnlag, og ærligheten ligger i
 * per-dimensjon «Ikke vurdert»/«Foreløpig»-visning + at uskårede rangeres sist – ikke i en samlet
 * confidence-blokk. Kilde- og eksempeldata-kravene er fortsatt ufravikelige.
 */

/**
 * Laveste samlede confidence som tillater publisering. BEVISST v1-verdi (ADR 0070).
 *
 * Helse-oppskriftsskårens confidence er strukturelt begrenset til ~0,47–0,55 så lenge bare 2 av 5
 * helse-delskårer har bevistyper (matrise/prosessering, biotilgjengelighet og matgruppe-utfall mangler
 * ennå). En terskel på 0,6 ville derfor holdt ENHVER oppskrift tilbake uansett datamengde. Repo-eier
 * har valgt å la godt dekkede retter publiseres på et ÆRLIG, lavere nivå – tydelig merket «grovt
 * estimert» (ADR 0059) – framfor å skjule dem. En godt dekket plantebasert rett lander rundt 0,47
 * (helse bindende); tynt dekkede retter (manglende dyrevelferds-/miljødata) holdes fortsatt igjen.
 * Heves igjen når flere bevistyper løfter helse-confidence-taket.
 */
export const MIN_PUBLISH_CONFIDENCE = 0.4;

/** Utfall av publiserings-gaten. */
export const PublicationDecisionStatus = z.enum(["publish", "hold"]);
export type PublicationDecisionStatus = z.infer<typeof PublicationDecisionStatus>;

export const PublicationDecision = z
  .object({
    status: PublicationDecisionStatus,
    /** Konkrete grunner til at innholdet holdes tilbake (tom ved `publish`). */
    blockers: z.array(z.string().min(1)).default([]),
    /** Ikke-blokkerende merknader. */
    notes: z.array(z.string().min(1)).default([]),
  })
  .refine((d) => d.status !== "publish" || d.blockers.length === 0, {
    message: "status 'publish' kan ikke ha blockers.",
    path: ["status"],
  })
  .refine((d) => d.status !== "hold" || d.blockers.length > 0, {
    message: "status 'hold' krever minst én blocker.",
    path: ["status"],
  });
export type PublicationDecision = z.infer<typeof PublicationDecision>;

/** Inndata til publiserings-gaten. Sammenstilles fra entiteten, dens evidens og skeptiker-resultatet. */
export interface PublicationGateInput {
  /** Har innholdet en kilde (provenance)? Ikke-forhandlelig krav. */
  hasSource: boolean;
  /** Er innholdet merket som eksempel-/placeholderdata? Da kan det ikke publiseres. */
  isExampleData: boolean;
  /** Samlet confidence for innholdet. */
  confidence: Confidence;
  /** Laveste tillatte confidence. Standard `MIN_PUBLISH_CONFIDENCE`. */
  minConfidence?: number;
  /**
   * Skal confidence under terskelen BLOKKERE publisering? Standard `true` (ingredienser m.m.).
   *
   * Oppskrifter setter `false` (ADR 0093/0094): en levedyktig rett publiseres også med tynt
   * grunnlag – ærligheten ligger i per-dimensjon «Ikke vurdert»/«Foreløpig»-visning og at uskårede
   * rangeres sist, ikke i en samlet confidence-blokk. En ugyldig confidence-verdi (NaN/feil skala)
   * blokkerer fortsatt uansett (det er en bug, ikke et tynt grunnlag); lav-men-gyldig blir et notat.
   */
  enforceConfidenceFloor?: boolean;
  /**
   * Ble det beregnet minst én skår? Standard `true`. Oppskrifter sender `false` når INGEN dimensjon
   * kunne beregnes – da er det ingenting å vise, så den auto-publiseres ikke (→ manuell kø), selv om
   * confidence-gulvet er av (ADR 0093/0094).
   */
  hasComputedScore?: boolean;
  /** Har oppskriften minst én serveringsrolle (#825)? Utelates for innhold som ikke er en oppskrift. */
  hasServingRole?: boolean;
  /** Status fra skeptiker-agenten, hvis kjørt. */
  skepticStatus?: SkepticReviewStatus;
  /** Antall åpne publiseringsblokkere fra skeptiker-agenten. */
  skepticPublishBlockers?: number;
  /** Finnes en kort forklaring i klart språk? */
  hasShortExplanation: boolean;
  /** Finnes en teknisk forklaring? */
  hasTechnicalExplanation: boolean;
  /**
   * Deterministiske publiseringsblokkere fra review-issue-deteksjonen (ADR 0102/0103): valgfri
   * ingrediens, uspesifisert/uklar mengde, mengde i fritekstnotat, ubrukt beholder, manglende
   * miljø-/velferds-/prisdata m.m. Hver streng er en konkret, ferdig formulert grunn.
   */
  deterministicBlockers?: string[];
}

/**
 * Avgjør deterministisk om innholdet kan publiseres. Returnerer en validert `PublicationDecision`
 * med alle blokkere samlet (ikke bare den første), slik at det er tydelig hva som må rettes.
 */
export function evaluatePublication(input: PublicationGateInput): PublicationDecision {
  const blockers: string[] = [];
  const notes: string[] = [];

  // Validér tall ved runtime: PublicationGateInput er bare et TS-grensesnitt, så en kaller kan sende
  // ugyldige verdier (NaN eller prosent-skala som 80). Gaten skal feile trygt (hold) på slikt.
  const confidenceCheck = Confidence.safeParse(input.confidence);
  const thresholdCheck = Confidence.safeParse(input.minConfidence ?? MIN_PUBLISH_CONFIDENCE);
  const minConfidence = thresholdCheck.success ? thresholdCheck.data : MIN_PUBLISH_CONFIDENCE;
  if (!thresholdCheck.success) {
    notes.push(
      `Ugyldig minConfidence oppgitt; bruker standard ${MIN_PUBLISH_CONFIDENCE} i stedet.`,
    );
  }

  // `hasComputedScore` defaulter til true (bakoverkompatibelt for ingredienser m.m.).
  const enforceConfidenceFloor = input.enforceConfidenceFloor ?? true;
  if (input.hasComputedScore === false) {
    blockers.push("Ingen skår kunne beregnes – ingenting å vise (auto-publiseres ikke).");
  }

  if (!input.hasSource) blockers.push("Mangler kilde (provenance).");
  if (input.hasServingRole === false) blockers.push("Mangler serveringsrolle.");
  if (input.isExampleData) blockers.push("Eksempeldata kan ikke publiseres.");
  if (!confidenceCheck.success) {
    // En ugyldig confidence (NaN/feil skala) er en bug og blokkerer ALLTID – også uten gulv.
    blockers.push("Ugyldig confidence-verdi (må være et tall i [0, 1]).");
  } else if (confidenceCheck.data < minConfidence) {
    if (enforceConfidenceFloor) {
      blockers.push(`Confidence ${confidenceCheck.data} er under terskelen ${minConfidence}.`);
    } else {
      // ADR 0093/0094: gulvet er av (oppskrift) – lav confidence blokkerer ikke, men noteres for
      // åpenhet. Tynne dimensjoner vises som «Ikke vurdert»/«Foreløpig» og rangeres sist i visningen.
      notes.push(
        `Lav samlet confidence (${confidenceCheck.data} < ${minConfidence}); publiseres med «Ikke vurdert»/«Foreløpig» på tynne dimensjoner og rangeres sist.`,
      );
    }
  }
  if (input.skepticStatus === "fail") {
    blockers.push("Skeptiker-agenten ga status 'fail'.");
  }
  if ((input.skepticPublishBlockers ?? 0) > 0) {
    blockers.push("Skeptiker-agenten har åpne publiseringsblokkere.");
  }
  if (!input.hasShortExplanation) blockers.push("Mangler kort forklaring (klart språk).");
  if (!input.hasTechnicalExplanation) blockers.push("Mangler teknisk forklaring.");
  for (const blocker of input.deterministicBlockers ?? []) {
    blockers.push(blocker);
  }

  if (input.skepticStatus === undefined) {
    notes.push("Ingen skeptiker-gjennomgang registrert.");
  } else if (input.skepticStatus === "pass_with_warnings") {
    notes.push("Skeptiker-agenten ga 'pass_with_warnings'.");
  }

  return PublicationDecision.parse({
    status: blockers.length === 0 ? "publish" : "hold",
    blockers,
    notes,
  });
}
