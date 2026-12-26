// Kildebelagte bevis lagt inn for ingredienser (ADR 0113/0147/0177): «fyll hull» fra agenter og redaktør
// lagres i databasen, mens eldre admin-bevis ligger i det committede pipeline-datasettet. Oppskrifts-
// skåringen må lese begge, ellers teller f.eks. et godkjent klimatall for mozzarella på ingredienssiden,
// men ikke i caprese. Samme «DB vinner, filer som reserve»-mønster som pris, kildedyr og datalån. Ren
// modul uten database, så den kan enhetstestes; lesingen bor i `lib/supabase/ingredient-admin-evidence.ts`.
import { createHash } from "node:crypto";
import {
  canonicalizeRows,
  groupEvidenceByIngredient,
  preferDbEvidence,
  relevantDbAdminEvidence,
  stableJson,
  type EvidenceItem,
} from "@etisk-mat/domain";
import { ingredientIdentity } from "./ingredient-id-bridge";
import { loadPipelineReference } from "./pipeline-reference";

export interface AdminEvidenceExpansion {
  /** Bevisene per ingrediens-id, DB foran filene for samme ingrediens og dimensjon. */
  evidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>;
  /** Innholdssignatur av DB-bevisene (for cache-nøkler). «seed» når databasen ikke har noen. */
  signature: string;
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
): AdminEvidenceExpansion {
  const relevant = relevantDbAdminEvidence(dbEvidence);
  const fromDb = scoredDbAdminEvidenceByIngredientId(relevant);
  const merged = groupEvidenceByIngredient(fileEvidence);
  for (const [ingredientId, dbItems] of fromDb) {
    merged.set(ingredientId, preferDbEvidence(merged.get(ingredientId) ?? [], dbItems));
  }
  return { evidenceByIngredientId: merged, signature: signatureOf(relevant) };
}

/** DB-bevis på den ene ingrediens-id-en (#608); en fil-id-rad går foran en UUID-rad for samme dimensjon. */
export function onCanonicalEvidenceIds(dbEvidence: readonly EvidenceItem[]): EvidenceItem[] {
  return canonicalizeRows(dbEvidence, ingredientIdentity, {
    idOf: (item) => item.subjectId ?? "",
    withId: (item, subjectId) => ({ ...item, subjectId }),
    discriminator: (item) => item.dimension ?? "",
  });
}

/**
 * Bevisene appen skårer oppskriftene med: DB-bevisene foran de committede filbevisene, på den ene
 * ingrediens-id-en. Felles for live-appen og fasittesten (#635), så testen aldri regner med et annet
 * grunnlag enn brukeren ser.
 */
export function appAdminEvidenceExpansion(
  dbEvidence: readonly EvidenceItem[],
): AdminEvidenceExpansion {
  return expandAdminEvidence(
    loadPipelineReference().adminEvidence,
    onCanonicalEvidenceIds(dbEvidence),
  );
}
