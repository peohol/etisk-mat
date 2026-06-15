// Kildestatus for en ingrediens' masse-faktatall (densityGramPerMl / gramPerPiece) til «Volum og
// vekt»-kortet. Matvaretabellen-importen produserer alt AttributeProvenance + EvidenceItem for disse
// (mapFood.ts: tetthet fra «1 dl = X g», standardvekt fra ekte «stk»-porsjon). Kortet skal vise at
// verdien er KILDEBELAGT når den er det – ikke en generisk «trenger egen kilde»-advarsel uansett.
//
// Avgrensning: dekker katalog-/Matvaretabellen-ingredienser. Live (Supabase) AttributeProvenance og
// pipeline-utkast belegges der de opprettes; mangler belegg, faller kortet tilbake på advarselen.

import type { AttributeProvenance, EvidenceItem } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { findSourceRecord } from "@etisk-mat/sources";

type MassAttribute = "densityGramPerMl" | "gramPerPiece";

/** Kildestatus for ett masse-faktatall. */
export interface MassFactProvenance {
  attribute: MassAttribute;
  /** Tittelen på kilden bak verdien (f.eks. «Matvaretabellen»). */
  sourceTitle: string;
  /** Er kilden godkjent for å reprodusere verdien i publiserte tall? */
  publishable: boolean;
}

const evidenceById = new Map(
  (matvaretabellenImport.evidence as EvidenceItem[]).map((item) => [item.id, item] as const),
);

const provenanceByIngredient = new Map<string, AttributeProvenance[]>();
for (const ap of matvaretabellenImport.attributeProvenance as AttributeProvenance[]) {
  if (ap.subjectType !== "ingredient" || !ap.subjectId) continue;
  if (ap.attribute !== "densityGramPerMl" && ap.attribute !== "gramPerPiece") continue;
  const list = provenanceByIngredient.get(ap.subjectId) ?? [];
  list.push(ap);
  provenanceByIngredient.set(ap.subjectId, list);
}

/** Kilde-id-en bak et masse-bevis (via attributtets `evidenceIds`). */
function backingSourceRecordId(ap: AttributeProvenance): string | undefined {
  for (const evidenceId of ap.evidenceIds) {
    const sourceRecordId = evidenceById.get(evidenceId)?.source.sourceRecordId;
    if (sourceRecordId !== undefined) return sourceRecordId;
  }
  return undefined;
}

/**
 * Er kilden bak `ap` godkjent for å reprodusere verdien? `densityGramPerMl` krever en kilde godkjent
 * for `density`-dimensjonen (jf. masse-/kildegaten, ADR 0082); `gramPerPiece` har ingen ren
 * `SourceDimension` og krever bare `approved + full`.
 */
function isPublishable(ap: AttributeProvenance, sourceRecordId: string | undefined): boolean {
  if (sourceRecordId === undefined) return false;
  const record = findSourceRecord(sourceRecordId);
  if (record === undefined) return false;
  if (record.approvalStatus !== "approved" || record.allowedUse !== "full") return false;
  if (ap.attribute === "densityGramPerMl") return record.allowedForDimensions.includes("density");
  return true;
}

/** Masse-faktatallenes kildestatus for en katalog-ingrediens (tom liste når ingen er belagt). */
export function massFactProvenanceFor(ingredientId: string): MassFactProvenance[] {
  const provenance = provenanceByIngredient.get(ingredientId) ?? [];
  return provenance.map((ap) => {
    const sourceRecordId = backingSourceRecordId(ap);
    const record = sourceRecordId !== undefined ? findSourceRecord(sourceRecordId) : undefined;
    return {
      attribute: ap.attribute as MassAttribute,
      sourceTitle: record?.title ?? "ukjent kilde",
      publishable: isPublishable(ap, sourceRecordId),
    };
  });
}
