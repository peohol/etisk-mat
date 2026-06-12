import { z } from "zod";
import { Confidence, Id, SubjectType } from "./common";
import { EvidenceValueBasis, EvidenceValueUnit } from "./evidence";
import { ScoreDimension } from "./score";

/**
 * Output fra fagagentene (ADR 0052 steg 9): kildebundne påstander for ÉN dimensjon og ÉN
 * ingrediens, lest ut av kildeutdrag agenten får i prompten (agenten henter aldri selv).
 *
 * Bevisst LETTERE enn `EvidenceItem`: agenten binder påstand → kilde (`sourceRecordId`) med
 * verdi/enhet/basis og confidence, mens orkestratoren – deterministisk kode – beriker til fulle
 * `EvidenceItem` (innebygd `SourceMetadata`, snapshot-referanser, `retrievedAt`, provenance) før
 * validering og lagring. Skåringsformlene leser som før kun validerte `EvidenceItem`.
 */
export const GatheredEvidenceClaim = z
  .object({
    /** Nøytral, etterprøvbar formulering av hva kilden faktisk sier. Norsk bokmål. */
    claim: z.string().min(1),
    /** Strukturert tallverdi der kilden oppgir en. */
    value: z.number().optional(),
    /** Enhet fra kontrollert vokabular (ADR 0010). */
    valueUnit: EvidenceValueUnit.optional(),
    /** Fritekst-enhet kun for spesialtilfeller som ikke dekkes av vokabularet. */
    valueUnitText: z.string().min(1).optional(),
    /** Hva verdien er målt per (per_100g, per_kg, absolute, ...). */
    valueBasis: EvidenceValueBasis.optional(),
    /** Hvilken godkjent kilde påstanden er lest ut av. */
    sourceRecordId: Id,
    confidence: Confidence,
    notes: z.string().min(1).optional(),
  })
  .refine((claim) => claim.value === undefined || claim.valueUnit !== undefined, {
    message: "Påstand med tallverdi (value) må ha valueUnit (kontrollert vokabular).",
    path: ["valueUnit"],
  })
  .refine((claim) => claim.value === undefined || claim.valueBasis !== undefined, {
    message: "Påstand med tallverdi (value) må ha valueBasis.",
    path: ["valueBasis"],
  });
export type GatheredEvidenceClaim = z.infer<typeof GatheredEvidenceClaim>;

export const GatheredEvidence = z.object({
  /** Dimensjonen fagagenten eier. Workflow-laget låser denne til input-dimensjonen. */
  dimension: ScoreDimension,
  subjectType: SubjectType,
  subjectId: Id,
  /** Kildebundne påstander. Kan være tom når kildeutdragene ikke gir belegg for noe. */
  claims: z.array(GatheredEvidenceClaim),
  /** Kort oppsummering på norsk bokmål av dekningen (hva kildene ga/ikke ga belegg for). */
  coverageSummary: z.string().min(1),
});
export type GatheredEvidence = z.infer<typeof GatheredEvidence>;
