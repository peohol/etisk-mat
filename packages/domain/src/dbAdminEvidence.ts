import type { EvidenceItem } from "./evidence";
import type { ScoreDimension } from "./score";

/**
 * Dimensjonene skåringen tar fra de redigerbare DB-bevisene (`ingredient_admin_evidence`). Bare klima:
 * pris kommer fra de versjonerte prisradene (ADR 0179), næring fra Matvaretabellen-rader og datalån
 * (ADR 0185/0131) og dyrevelferd fra kildedyret (ADR 0136). Eldre DB-bevis for de andre dimensjonene
 * (f.eks. pris godkjent i den avviklede admin-flyten) ville ellers telt i tillegg og gitt dobbelttelling.
 * Felles for nettsiden og pipelinen, så begge skårer likt.
 */
export const DB_ADMIN_EVIDENCE_DIMENSIONS: ReadonlySet<ScoreDimension> = new Set(["environment"]);

/** DB-bevisene skåringen faktisk bruker (se {@link DB_ADMIN_EVIDENCE_DIMENSIONS}). */
export function relevantDbAdminEvidence(items: readonly EvidenceItem[]): EvidenceItem[] {
  return items.filter(
    (item) =>
      item.subjectType === "ingredient" &&
      item.subjectId !== undefined &&
      item.dimension !== undefined &&
      DB_ADMIN_EVIDENCE_DIMENSIONS.has(item.dimension),
  );
}

/** Grupperer ingrediensbevis per ingrediens-id (bevis uten ingrediens hoppes over). */
export function groupEvidenceByIngredient(
  items: readonly EvidenceItem[],
): Map<string, EvidenceItem[]> {
  const map = new Map<string, EvidenceItem[]>();
  for (const item of items) {
    if (item.subjectType !== "ingredient" || item.subjectId === undefined) continue;
    const list = map.get(item.subjectId) ?? [];
    list.push(item);
    map.set(item.subjectId, list);
  }
  return map;
}

/**
 * Én ingrediens' bevis med DB-bevisene foran filbevisene: har databasen bevis for en dimensjon,
 * erstatter de filbevisene for akkurat den dimensjonen (databasen er sannheten, ADR 0177), så samme
 * hull aldri telles to ganger. Øvrige filbevis beholdes.
 */
export function preferDbEvidence(
  fileItems: readonly EvidenceItem[],
  dbItems: readonly EvidenceItem[],
): EvidenceItem[] {
  if (dbItems.length === 0) return [...fileItems];
  const dbDimensions = new Set(dbItems.map((item) => item.dimension));
  return [...fileItems.filter((item) => !dbDimensions.has(item.dimension)), ...dbItems];
}
