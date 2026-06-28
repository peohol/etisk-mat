// Kildestatus for en ingrediens' masse-faktatall (densityGramPerMl / gramPerPiece) til «Volum og
// vekt»-kortet. Kortet skal vise at verdien er KILDEBELAGT når den er det – ikke en generisk
// «trenger egen kilde»-advarsel uansett.
//
// To kilder, i prioritert rekkefølge:
//   1. Katalog-provenance: Matvaretabellen-importen produserer AttributeProvenance + EvidenceItem
//      for sine ingredienser (mapFood.ts). Eksakt oppslag på ingrediens-id.
//   2. Re-utledning: for ingredienser UTEN katalog-provenance (pipeline-utkast, live-rader) utledes
//      kilden DETERMINISTISK på nytt fra navnet via `resolveIngredientMassFacts` (Matvaretabellen
//      primær, FAO fallback, ADR 0084) – men kun når den re-utledede verdien STEMMER med verdien
//      ingrediensen faktisk viser (ingen feilattribuering).

import type { AttributeProvenance, EvidenceItem, Ingredient } from "@etisk-mat/domain";
import { matvaretabellenImport, resolveIngredientMassFacts } from "@etisk-mat/matvaretabellen";
import { findSourceRecord } from "@etisk-mat/sources";

type MassAttribute = "densityGramPerMl" | "gramPerPiece";

/** Kildestatus for ett masse-faktatall. */
export interface MassFactProvenance {
  attribute: MassAttribute;
  /** Tittelen på kilden bak verdien (f.eks. «Matvaretabellen»). */
  sourceTitle: string;
  /** Kilde-record-id-en (f.eks. «src-matvaretabellen»), for å lenke til kildekortet. */
  sourceId?: string;
  /** Er kilden godkjent for å reprodusere verdien i publiserte tall? */
  publishable: boolean;
}

const TS = "2026-01-01T00:00:00.000Z"; // kun til builder-kall; ingenting persisteres her

const catalogEvidenceById = new Map(
  (matvaretabellenImport.evidence as EvidenceItem[]).map((item) => [item.id, item] as const),
);

const catalogProvenanceByIngredient = new Map<string, AttributeProvenance[]>();
for (const ap of matvaretabellenImport.attributeProvenance as AttributeProvenance[]) {
  if (ap.subjectType !== "ingredient" || !ap.subjectId) continue;
  if (ap.attribute !== "densityGramPerMl" && ap.attribute !== "gramPerPiece") continue;
  const list = catalogProvenanceByIngredient.get(ap.subjectId) ?? [];
  list.push(ap);
  catalogProvenanceByIngredient.set(ap.subjectId, list);
}

/** Er kilden godkjent for å reprodusere verdien? `densityGramPerMl` krever `density`-dimensjonen. */
function publishableFor(
  attribute: MassAttribute,
  sourceRecordId: string | undefined,
): {
  publishable: boolean;
  sourceTitle: string;
  sourceId?: string;
} {
  const record = sourceRecordId !== undefined ? findSourceRecord(sourceRecordId) : undefined;
  if (record === undefined) return { publishable: false, sourceTitle: "ukjent kilde" };
  const approved = record.approvalStatus === "approved" && record.allowedUse === "full";
  const publishable =
    approved &&
    (attribute !== "densityGramPerMl" || record.allowedForDimensions.includes("density"));
  return { publishable, sourceTitle: record.title, sourceId: record.id };
}

/** Kilde-id-en bak et masse-bevis (via attributtets `evidenceIds`), gitt et bevis-oppslag. */
function backingSourceRecordId(
  ap: AttributeProvenance,
  evidenceById: ReadonlyMap<string, EvidenceItem>,
): string | undefined {
  for (const evidenceId of ap.evidenceIds) {
    const sourceRecordId = evidenceById.get(evidenceId)?.source.sourceRecordId;
    if (sourceRecordId !== undefined) return sourceRecordId;
  }
  return undefined;
}

/** Katalog-provenance (Matvaretabellen-importen) for en ingrediens-id. */
function fromCatalog(ingredientId: string): MassFactProvenance[] {
  const provenance = catalogProvenanceByIngredient.get(ingredientId) ?? [];
  return provenance.map((ap) => {
    const { publishable, sourceTitle, sourceId } = publishableFor(
      ap.attribute as MassAttribute,
      backingSourceRecordId(ap, catalogEvidenceById),
    );
    return { attribute: ap.attribute as MassAttribute, sourceTitle, sourceId, publishable };
  });
}

/** Relativ/absolutt toleranse for at en re-utledet verdi «stemmer» med den viste. */
function valuesMatch(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
}

/** Re-utled kilden fra navnet (pipeline-utkast/live) – kun når verdien stemmer med den viste. */
function fromResolver(ingredient: Ingredient): MassFactProvenance[] {
  const resolved = resolveIngredientMassFacts(ingredient.id, ingredient.canonicalName, TS);
  if (resolved === undefined) return [];
  const evidenceById = new Map(resolved.evidence.map((item) => [item.id, item] as const));
  const result: MassFactProvenance[] = [];
  for (const ap of resolved.attributeProvenance) {
    const attribute = ap.attribute as MassAttribute;
    const shown =
      attribute === "densityGramPerMl" ? ingredient.densityGramPerMl : ingredient.gramPerPiece;
    // Bare attributter der den re-utledede verdien faktisk er den ingrediensen viser.
    if (shown === undefined || ap.value === undefined || !valuesMatch(ap.value, shown)) continue;
    const { publishable, sourceTitle, sourceId } = publishableFor(
      attribute,
      backingSourceRecordId(ap, evidenceById),
    );
    result.push({ attribute, sourceTitle, sourceId, publishable });
  }
  return result;
}

/**
 * Masse-faktatallenes kildestatus for en ingrediens. Katalog-provenance (Matvaretabellen-importen)
 * har forrang; ellers re-utledes kilden deterministisk fra navnet (verdi-verifisert). Tom liste når
 * ingen kilde dekker verdien.
 */
export function massFactProvenanceFor(ingredient: Ingredient): MassFactProvenance[] {
  const catalog = fromCatalog(ingredient.id);
  if (catalog.length > 0) return catalog;
  return fromResolver(ingredient);
}
