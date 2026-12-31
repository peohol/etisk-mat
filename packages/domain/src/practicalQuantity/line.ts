import type { PracticalMeasure } from "../ingredientLinePresentation";
import { displayToCanonical, type CanonicalQuantity, type DisplayUnit } from "../units";

/** Mengden på en ingredienslinje og vektene som trengs for å vise den i andre enheter. */
export interface QuantityLine {
  displayUnit?: DisplayUnit;
  displayQuantity?: number;
  /** Nedre verdi når kilden oppgir et intervall («2–3 skiver»). */
  displayQuantityMin?: number;
  /** Telt delenhet, f.eks. «fedd»/«skive»/«båt» (ADR 0099). Vises i stedet for «stk». */
  countedUnit?: string;
  /** Linjens egen kanoniske masse i gram (oppgitt direkte, canonicalUnit «g»). */
  canonicalGrams?: number;
  /** Linjens egen kanoniske VOLUM i ml (oppgitt direkte, canonicalUnit «ml»). */
  canonicalMl?: number;
  /** Standardvekt per HEL vare (ingrediensnivå). */
  gramPerPiece?: number;
  /** Kildebelagte standardvekter per telt delenhet (g per fedd/skive/båt, ADR 0123). */
  gramPerCountedUnit?: Record<string, number>;
  /** Tetthet (g/ml) på ingrediensnivå – muliggjør masse↔volum-veksling. */
  densityGramPerMl?: number;
  /** Et mål som er lettere å bruke enn vekten, når kilden oppgir det (`practicalMeasure`). Vises først. */
  practicalMeasure?: PracticalMeasure;
  /** Mengden er kildens egen, i metriske mål (`isMetricInSource`). */
  isMetricInSource?: boolean;
}

/**
 * Kanonisk mengde (g eller ml) for hele linjen, skalert. Samme prioritering som skåringen (`mass.ts`): en telt linje
 * bruker sin egen kanoniske mengde foran standardvekten per HEL vare, og `gramPerPiece` gjelder aldri en telt
 * delenhet (`countedUnit`, ADR 0099). `null` når vekten er ukjent.
 */
export function scaledCanonical(line: QuantityLine, scale: number): CanonicalQuantity | null {
  const { displayQuantity, displayUnit, countedUnit } = line;
  if (displayQuantity === undefined || displayUnit === undefined) return null;
  if (displayUnit !== "stk") return displayToCanonical(displayQuantity * scale, displayUnit);
  if (line.canonicalGrams !== undefined)
    return { quantity: line.canonicalGrams * scale, unit: "g" };
  if (line.canonicalMl !== undefined) return { quantity: line.canonicalMl * scale, unit: "ml" };
  const gramsEach =
    countedUnit === undefined ? line.gramPerPiece : line.gramPerCountedUnit?.[countedUnit];
  return gramsEach !== undefined && gramsEach > 0
    ? { quantity: displayQuantity * scale * gramsEach, unit: "g" }
    : null;
}

/** Linjens masse og volum, så langt de er kjent. Det ene regnes av det andre når tettheten er kjent. */
export function scaledMassAndVolume(
  line: QuantityLine,
  scale: number,
): { grams?: number; ml?: number } {
  const canonical = scaledCanonical(line, scale);
  if (canonical === null) return {};
  const density =
    line.densityGramPerMl !== undefined && line.densityGramPerMl > 0
      ? line.densityGramPerMl
      : undefined;
  const { quantity, unit } = canonical;
  if (unit === "g")
    return { grams: quantity, ...(density !== undefined ? { ml: quantity / density } : {}) };
  return { ml: quantity, ...(density !== undefined ? { grams: quantity * density } : {}) };
}
