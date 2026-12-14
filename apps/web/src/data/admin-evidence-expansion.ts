// Kildebelagte bevis lagt inn for ingredienser (ADR 0113/0147/0177): «fyll hull» fra agenter og redaktør
// lagres i databasen, mens eldre admin-bevis ligger i det committede pipeline-datasettet. Oppskrifts-
// skåringen må lese begge, ellers teller f.eks. et godkjent klimatall for mozzarella på ingredienssiden,
// men ikke i caprese. Samme «DB vinner, filer som reserve»-mønster som pris, kildedyr og datalån. Ren
// modul uten database, så den kan enhetstestes; lesingen bor i `lib/supabase/ingredient-admin-evidence.ts`.
import { createHash } from "node:crypto";
import {
  dbEvidenceForIngredient,
  groupEvidenceByIngredient,
  preferDbEvidence,
  relevantDbAdminEvidence,
  type EvidenceItem,
} from "@etisk-mat/domain";

export interface AdminEvidenceExpansion {
  /** Bevisene per ingrediens-id, DB foran filene for samme ingrediens og dimensjon. */
  evidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>;
  /** Innholdssignatur av DB-bevisene (for cache-nøkler). «seed» når databasen ikke har noen. */
  signature: string;
}

/** Stabil JSON med sorterte nøkler, så samme innhold alltid gir samme tekst. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/**
 * Innholdssignatur av HELE bevisene (alle felt skåringen kan lese, f.eks. confidence), sortert og
 * hashet, så samme innhold gir samme korte nøkkel og enhver endring gir en ny.
 */
function signatureOf(items: readonly EvidenceItem[]): string {
  if (items.length === 0) return "seed";
  const body = items.map(stableJson).sort().join("\n");
  return createHash("sha256").update(body).digest("hex");
}

/**
 * DB-bevisene per ingrediens, avgrenset til dimensjonene skåringen bruker. Samme utvalg som
 * {@link expandAdminEvidence}, så ingredienssiden, hull-oversikten og agent-API-et ser det skåringen ser:
 * en eldre redaktørpris i databasen skjuler ikke et prishull den ikke fyller i oppskriftene (#628).
 */
export function scoredDbAdminEvidenceByIngredientId(
  dbEvidence: readonly EvidenceItem[],
): Map<string, EvidenceItem[]> {
  return groupEvidenceByIngredient(relevantDbAdminEvidence(dbEvidence));
}

/**
 * Slår sammen filbevis og DB-bevis. Har databasen bevis for en ingrediens og dimensjon, erstatter de
 * filbevisene for akkurat det paret (databasen er sannheten, ADR 0177), så samme hull aldri telles to
 * ganger. Øvrige filbevis beholdes.
 */
export function expandAdminEvidence(
  fileEvidence: readonly EvidenceItem[],
  dbEvidence: readonly EvidenceItem[],
  /** Kjente fil-id-er og id-broen til databasen, så bevis lagret på en ingrediens' UUID også teller. */
  bridge?: { fileIds: Iterable<string>; toDbId: (fileId: string) => string },
): AdminEvidenceExpansion {
  const relevant = relevantDbAdminEvidence(dbEvidence);
  const fromDb = scoredDbAdminEvidenceByIngredientId(relevant);
  const merged = groupEvidenceByIngredient(fileEvidence);
  const ingredientIds = new Set(fromDb.keys());
  for (const fileId of bridge?.fileIds ?? []) {
    if (fromDb.has(bridge!.toDbId(fileId))) ingredientIds.add(fileId);
  }
  for (const ingredientId of ingredientIds) {
    const dbItems = bridge
      ? dbEvidenceForIngredient(fromDb, ingredientId, bridge.toDbId)
      : (fromDb.get(ingredientId) ?? []);
    merged.set(ingredientId, preferDbEvidence(merged.get(ingredientId) ?? [], dbItems));
  }
  return { evidenceByIngredientId: merged, signature: signatureOf(relevant) };
}
