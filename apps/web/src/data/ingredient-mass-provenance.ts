// Kildestatus for en ingrediens' masse-faktatall (densityGramPerMl / gramPerPiece) til «Volum og
// vekt»-kortet. Kortet skal vise at verdien er KILDEBELAGT når den er det – ikke en generisk
// «trenger egen kilde»-advarsel uansett.
//
// Tre kilder, i prioritert rekkefølge:
//   1. Katalog-provenance: Matvaretabellen-importen produserer AttributeProvenance + EvidenceItem
//      for sine ingredienser (mapFood.ts). Eksakt oppslag på ingrediens-id.
//   2. Lagret Matvaretabellen-rad (ADR 0185) som ga ingrediensen tallet, eventuelt en stedfortreder.
//   3. Re-utledning: for ingredienser UTEN katalog-provenance (pipeline-utkast, live-rader) utledes
//      kilden DETERMINISTISK på nytt fra navnet via `resolveIngredientMassFacts` (Matvaretabellen
//      primær, FAO fallback, ADR 0084) – men kun når den re-utledede verdien STEMMER med verdien
//      ingrediensen faktisk viser (ingen feilattribuering).

import type { AttributeProvenance, EvidenceItem, Ingredient } from "@etisk-mat/domain";
import {
  matvaretabellenImport,
  resolveIngredientMassFacts,
  type MassAttribute,
  type SnapshotMassSource,
} from "@etisk-mat/matvaretabellen";
import { findSourceRecord } from "@etisk-mat/sources";

/** Kildestatus for ett masse-faktatall. */
export interface MassFactProvenance {
  attribute: MassAttribute;
  /** Tittelen på kilden bak verdien (f.eks. «Matvaretabellen»). */
  sourceTitle: string;
  /** Kilde-record-id-en (f.eks. «src-matvaretabellen»), for å lenke til kildekortet. */
  sourceId?: string;
  /** Er kilden godkjent for å reprodusere verdien i publiserte tall? */
  publishable: boolean;
  /** Beviset tallet er lest fra. */
  evidence?: EvidenceItem;
  /** Tallet er lest av en stedfortreder. */
  standIn: boolean;
  /** Navnet på stedfortrederen, når det er kjent. */
  standInFoodName?: string;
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

/** Kildestatusen for et sporet attributt, fra beviset bak det (via `evidenceIds`). */
function fromProvenance(
  ap: AttributeProvenance,
  evidenceById: ReadonlyMap<string, EvidenceItem>,
): MassFactProvenance {
  const evidence = ap.evidenceIds
    .map((id) => evidenceById.get(id))
    .find((item) => item?.source.sourceRecordId !== undefined);
  const attribute = ap.attribute as MassAttribute;
  return {
    attribute,
    ...publishableFor(attribute, evidence?.source.sourceRecordId),
    ...(evidence ? { evidence } : {}),
    standIn: false,
  };
}

/** Katalog-provenance (Matvaretabellen-importen) for en ingrediens-id. */
function fromCatalog(ingredientId: string): MassFactProvenance[] {
  const provenance = catalogProvenanceByIngredient.get(ingredientId) ?? [];
  return provenance.map((ap) => fromProvenance(ap, catalogEvidenceById));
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
    result.push(fromProvenance(ap, evidenceById));
  }
  return result;
}

/** Kilden til vektene en lagret Matvaretabellen-rad ga (#700) – kun når verdien er den som vises. */
function fromSnapshot(
  ingredient: Ingredient,
  sources: readonly SnapshotMassSource[],
): MassFactProvenance[] {
  return sources.flatMap(({ attribute, value, evidence, standIn, standInFoodName }) => {
    const shown = ingredient[attribute];
    if (shown === undefined || !valuesMatch(value, shown)) return [];
    return [
      {
        attribute,
        ...publishableFor(attribute, evidence.source.sourceRecordId),
        evidence,
        standIn,
        ...(standInFoodName !== undefined ? { standInFoodName } : {}),
      },
    ];
  });
}

/**
 * Masse-faktatallenes kildestatus for en ingrediens, avgjort for hvert tall for seg: katalogens egen
 * kilde først, så den lagrede raden tallet kom fra (`snapshotSources`), ellers en deterministisk
 * re-utledning fra navnet. De to siste brukes bare når verdien stemmer med den som vises. Et tall ingen
 * kilde dekker, er ikke med.
 */
export function massFactProvenanceFor(
  ingredient: Ingredient,
  snapshotSources: readonly SnapshotMassSource[] = [],
): MassFactProvenance[] {
  const byAttribute = new Map<MassAttribute, MassFactProvenance>();
  for (const item of [
    ...fromCatalog(ingredient.id),
    ...fromSnapshot(ingredient, snapshotSources),
    ...fromResolver(ingredient),
  ]) {
    if (!byAttribute.has(item.attribute)) byAttribute.set(item.attribute, item);
  }
  return [...byAttribute.values()];
}

/** Hvordan ett av tallene på «Volum og vekt»-kortet skal forklares for leseren. */
export interface MassFactNote {
  attribute: MassAttribute;
  /** `sourced`: egen kilde. `stand_in`: lest av en lignende matvare. `missing`: ingen kilde ennå. */
  status: "sourced" | "stand_in" | "missing";
  provenance?: MassFactProvenance;
}

/**
 * Én forklaring for hvert tall ingrediensen viser. Vekt per volum og per stykk kan ha ulik kilde, og bare den
 * ene kan være lånt (#723), så merkingen følger alltid tallet, aldri kortet som helhet.
 */
export function massFactNotes(
  ingredient: Ingredient,
  snapshotSources?: readonly SnapshotMassSource[],
): MassFactNote[] {
  const provenance = massFactProvenanceFor(ingredient, snapshotSources);
  return (["densityGramPerMl", "gramPerPiece"] as const)
    .filter((attribute) => ingredient[attribute] !== undefined)
    .map((attribute) => {
      const own = provenance.find((item) => item.attribute === attribute);
      if (!own?.publishable) return { attribute, status: "missing" };
      return { attribute, status: own.standIn ? "stand_in" : "sourced", provenance: own };
    });
}
