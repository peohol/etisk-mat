import type { EvidenceItem, SourceDimension, SourceRecord } from "@etisk-mat/domain";

/**
 * Kildegodkjenning for bevis (ADR 0022): er hvert `EvidenceItem` underbygget av en GODKJENT kilde
 * for den aktuelle dimensjonen, slik at verdien kan inngå i PUBLISERT output?
 *
 * Dette er en REN, forklarbar sjekk – ingen håndheving, ingen kasting, ingen datainnhenting. Den
 * komplementerer `assessMassProvenanceCoverage`: massehjelperen gater de masse-bestemmende
 * faktatallene, denne gater at selve bevisverdiene (f.eks. næringstall) kommer fra en kilde som er
 * vurdert og tillatt brukt.
 *
 * Et bevis regnes som godkjent når kilden (`source.sourceRecordId`) peker på en `SourceRecord` som:
 * 1. finnes i `sourceRecordsById`,
 * 2. har `approvalStatus === "approved"`,
 * 3. har `allowedUse === "full"` – en `approved` kilde kan fortsatt være `reference_only`, som IKKE
 *    tillater å reprodusere selve verdien i publisert output, og
 * 4. har `requiredDimension` blant `allowedForDimensions`.
 *
 * Merk: `EvidenceItem.dimension` (`ScoreDimension`) og `SourceRecord.allowedForDimensions`
 * (`SourceDimension`) er ulike vokabularer, så kalleren oppgir hvilken `SourceDimension` bevisene må
 * være godkjent for (f.eks. `"nutrition"` for næringstall). Avgrensning: ingen confidence-terskel og
 * ingen value-/basis-sjekk her – kun kildegodkjenning.
 */

/** Hvorfor et bevis er (u)godkjent for publisering. */
export type EvidenceApprovalReason =
  | "approved"
  | "missing_source_record_id"
  | "source_record_not_found"
  | "not_approved"
  | "use_not_permitted"
  | "dimension_not_allowed";

/** Godkjenningsstatus for ett bevis. */
export interface EvidenceApprovalStatus {
  evidenceId: string;
  approved: boolean;
  reason: EvidenceApprovalReason;
}

export interface EvidenceSourceApprovalInput {
  evidence: readonly EvidenceItem[];
  sourceRecordsById: ReadonlyMap<string, SourceRecord>;
  /** Hvilken `SourceDimension` bevisene må være godkjent for (f.eks. "nutrition"). */
  requiredDimension: SourceDimension;
}

export interface EvidenceSourceApprovalResult {
  total: number;
  approvedCount: number;
  /** Bevisene som ikke er fra en godkjent kilde (delmengde av `perEvidence`). */
  unapproved: EvidenceApprovalStatus[];
  perEvidence: EvidenceApprovalStatus[];
  /** True bare hvis ALLE bevis er fra en godkjent kilde for dimensjonen (vakuøst true ved tomt). */
  publishable: boolean;
  caveats: string[];
}

/**
 * Er en kilde godkjent og tillatt brukt for å REPRODUSERE en verdi i publisert output
 * (`approvalStatus === "approved"` og `allowedUse === "full"`)? UTEN dimensjonssjekk – ment for
 * tilfeller der dimensjonen ikke er entydig, f.eks. masse-faktatall som `densityGramPerMl`/
 * `gramPerPiece` (det finnes ingen ren `SourceDimension` for fysiske mål). Kalleren kan legge på en
 * dimensjonssjekk selv der det er relevant (se `assessEvidenceSourceApproval`).
 */
export function isSourceRecordPublishable(record: SourceRecord | undefined): boolean {
  return (
    record !== undefined && record.approvalStatus === "approved" && record.allowedUse === "full"
  );
}

/** Vurderer ett bevis mot kilderegisteret for en gitt dimensjon. */
function approveEvidence(
  evidence: EvidenceItem,
  sourceRecordsById: ReadonlyMap<string, SourceRecord>,
  requiredDimension: SourceDimension,
): EvidenceApprovalReason {
  const sourceRecordId = evidence.source.sourceRecordId;
  if (sourceRecordId === undefined) return "missing_source_record_id";
  const record = sourceRecordsById.get(sourceRecordId);
  if (record === undefined) return "source_record_not_found";
  if (record.approvalStatus !== "approved") return "not_approved";
  if (record.allowedUse !== "full") return "use_not_permitted";
  if (!record.allowedForDimensions.includes(requiredDimension)) return "dimension_not_allowed";
  return "approved";
}

/** Forklarende tekst per ugodkjent-årsak (norsk bokmål). */
const REASON_TEXT: Record<Exclude<EvidenceApprovalReason, "approved">, string> = {
  missing_source_record_id: "kilden mangler sourceRecordId (ingen kobling til kilderegisteret)",
  source_record_not_found: "kilderegister-oppføringen finnes ikke",
  not_approved: "kilden er ikke godkjent (approvalStatus ≠ approved)",
  use_not_permitted: "kildens allowedUse tillater ikke å reprodusere verdien (≠ full)",
  dimension_not_allowed: "kilden er ikke godkjent for denne dimensjonen",
};

/**
 * Vurderer kildegodkjenning for et sett bevis. Kaster aldri – manglende/ugodkjente kilder gir
 * `approved: false` med en årsak og en forklarende `caveat`.
 */
export function assessEvidenceSourceApproval(
  input: EvidenceSourceApprovalInput,
): EvidenceSourceApprovalResult {
  const { evidence, sourceRecordsById, requiredDimension } = input;

  const perEvidence: EvidenceApprovalStatus[] = evidence.map((ev) => {
    const reason = approveEvidence(ev, sourceRecordsById, requiredDimension);
    return { evidenceId: ev.id, approved: reason === "approved", reason };
  });

  const unapproved = perEvidence.filter((e) => !e.approved);
  const approvedCount = perEvidence.length - unapproved.length;
  const publishable = unapproved.length === 0;

  const caveats: string[] = [
    `Kildegodkjenning for bevis (dimensjon "${requiredDimension}"): krever approved kilde med ` +
      "allowedUse=full og dimensjonen blant allowedForDimensions (ADR 0022). Ingen confidence-terskel.",
  ];
  for (const e of unapproved) {
    if (e.reason === "approved") continue;
    caveats.push(`Bevis "${e.evidenceId}": ${REASON_TEXT[e.reason]}.`);
  }
  if (!publishable) {
    caveats.push("Ikke publiserbar: minst ett bevis mangler en godkjent kilde.");
  }

  return {
    total: perEvidence.length,
    approvedCount,
    unapproved,
    perEvidence,
    publishable,
    caveats,
  };
}
