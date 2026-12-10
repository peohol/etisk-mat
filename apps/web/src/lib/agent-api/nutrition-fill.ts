import type { IngredientDataBorrow } from "@etisk-mat/domain";

/**
 * «Fyll hull» for næring (ADR 0177): agenten velger en ingrediens å låne næringsinnhold fra (datalån,
 * ADR 0130/0131), og koden kopierer tallene deterministisk fra Matvaretabellen-snapshotet. Ren logikk
 * uten server-avhengigheter, så den kan enhetstestes.
 */

export const NUTRITION_EXISTING_BORROW_REASON =
  "Ingrediensen har allerede et datalån (f.eks. for vekt) som en redaktør har lagt inn. En agent overskriver det ikke; et menneske må utvide lånet.";
export const NUTRITION_BORROWS_UNVERIFIED_REASON =
  "Klarte ikke å sjekke om ingrediensen allerede har et datalån. Prøv igjen senere.";
export const NUTRITION_UNKNOWN_BORROWER_REASON =
  "Ingrediensen finnes ikke i registeret som kan låne data, så næring kan ikke lånes hit.";

/**
 * Hvorfor en agent ikke kan fylle næringshullet, eller null. Et eksisterende lån (fra databasen eller
 * kode-seedet) er en redaktørs valg: et nytt lån ville erstatte hele raden (DB vinner per låntaker) og
 * kunne fjerne et vektlån, så agenten lar det være. `null` betyr at lånene ikke kunne leses.
 */
export function nutritionFillBlockedReason(
  ingredientId: string,
  isKnownBorrower: boolean,
  existingBorrows: readonly IngredientDataBorrow[] | null,
): string | null {
  if (!isKnownBorrower) return NUTRITION_UNKNOWN_BORROWER_REASON;
  // Fail closed: kunne ikke lånene leses, vet vi ikke om et redaktørlån ville blitt overskrevet.
  if (existingBorrows === null) return NUTRITION_BORROWS_UNVERIFIED_REASON;
  if (existingBorrows.some((borrow) => borrow.ingredientId === ingredientId)) {
    return NUTRITION_EXISTING_BORROW_REASON;
  }
  return null;
}

export const NUTRITION_SNAPSHOTS_UNVERIFIED_REASON =
  "Klarte ikke å sjekke om ingrediensen allerede har næringsinnhold hentet fra Matvaretabellen. Prøv igjen senere.";
export const NUTRITION_EXISTING_SNAPSHOT_REASON =
  "Ingrediensen har allerede næringsinnhold hentet fra Matvaretabellen. En agent erstatter det ikke; skal det byttes, må den gjeldende raden først fjernes.";

/**
 * Sperre mot å erstatte en gjeldende næringsrad fra Matvaretabellen (ADR 0185), for begge fyllemåtene:
 * en ny rad ville erstatte en kontrollert rad, og et lån vinner over raden. Hullet kan se åpent ut selv
 * om raden finnes (lesefeil i oversikten, dobbelt kall, ny reservasjon), så sjekken gjøres strengt her.
 * `null` som rader betyr at de ikke kunne leses (fail closed).
 */
export function nutritionSnapshotFillBlock(
  ingredientId: string,
  currentSnapshots: readonly { ingredientId: string }[] | null,
): { code: "unavailable" | "already_covered"; message: string } | null {
  if (currentSnapshots === null) {
    return { code: "unavailable", message: NUTRITION_SNAPSHOTS_UNVERIFIED_REASON };
  }
  if (currentSnapshots.some((snapshot) => snapshot.ingredientId === ingredientId)) {
    return { code: "already_covered", message: NUTRITION_EXISTING_SNAPSHOT_REASON };
  }
  return null;
}

/**
 * Samme fylling: lånet i databasen er fortsatt nøyaktig agentens (samme utlåner og begrunnelse, og ikke
 * utvidet med vekt). Bare da kan en underkjent fylling fjernes uten å slette en redaktørs arbeid.
 */
export function isSameAgentNutritionFill(
  stored: IngredientDataBorrow | undefined,
  lenderId: string,
  rationale: string,
): boolean {
  return (
    stored !== undefined &&
    stored.nutritionFromId === lenderId &&
    stored.densityFromId === undefined &&
    stored.rationale.trim() === rationale.trim()
  );
}
