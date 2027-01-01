import type { GapNotApplicableReason, IngredientGapDimension } from "@etisk-mat/domain";

/** Hva et område heter i de to setningene under. */
const DIMENSION_WORDS: Record<IngredientGapDimension, { subject: string; affected: string }> = {
  environment: { subject: "miljøavtrykk", affected: "miljøtallet" },
  welfare: { subject: "dyrevelferd", affected: "dyrevelferdstallet" },
  price: { subject: "pris", affected: "prisen på en rett" },
  nutrition: { subject: "næringsinnhold", affected: "næringsinnholdet i en rett" },
};

/** Hvorfor et område er «ikke aktuelt» for en ingrediens (ADR 0178), i hverdagsspråk til leseren. */
export function notApplicableText(
  dimension: IngredientGapDimension,
  reason: GapNotApplicableReason,
): string {
  const { subject, affected } = DIMENSION_WORDS[dimension];
  return reason === "negligible"
    ? `Brukes i så små mengder at det ikke påvirker ${affected}.`
    : `Vi regner ikke med ${subject} for denne ingrediensen.`;
}
