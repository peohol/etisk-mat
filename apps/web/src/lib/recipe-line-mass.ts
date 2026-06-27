/**
 * Klientrygg, ren hjelper for «~X g»-massehintet ved siden av en telt (`stk`) ingredienslinje.
 *
 * Bevisst i en EGEN modul uten server-avhengigheter: `recipe-data.ts` trekker inn Node-moduler
 * (matvaretabellen → `node:crypto`/`node:fs`) via snapshot-hashen, så en `client`-komponent kan bare
 * TYPE-importere derfra. Denne logikken brukes av `RecipeDetail` (client), så den må stå for seg selv.
 */

// Kun type-import (erased ved kompilering) – `@etisk-mat/domain` er ren Zod uten Node-avhengigheter,
// så dette holder modulen klientrygg.
import type { DisplayUnit } from "@etisk-mat/domain";

/** Minimal linjeform massehintet trenger (strukturell delmengde av `RecipeIngredientView`). */
export interface MassHintLine {
  displayUnit?: DisplayUnit;
  displayQuantity?: number;
  /** Telt delenhet, f.eks. «fedd» (ADR 0099). */
  countedUnit?: string;
  /** Linjens egen kanoniske masse i gram (oppgitt direkte). */
  canonicalGrams?: number;
  /** Standardvekt per HEL vare (ingrediensnivå). */
  gramPerPiece?: number;
  /** Tetthet (g/ml) på ingrediensnivå – muliggjør masse↔volum-hintet. */
  densityGramPerMl?: number;
}

/**
 * «~X g»-massehint for en telt (`stk`) ingredienslinje, skalert med porsjonene. Returnerer `null`
 * når ingen masse skal vises.
 *
 * Bruker linjens EGEN kanoniske masse (`canonicalGrams`) når den finnes – samme gram skåringen
 * bruker. Standardvekt per HEL vare (`gramPerPiece`) brukes KUN som reserve for hele stykker; for en
 * telt DELENHET (`countedUnit`, f.eks. «fedd») uten eksplisitt masse vises INGEN hint, aldri
 * hel-vare-vekten – samme nekt som masselaget gjør (ADR 0099). Ikke-`stk`-linjer gir `null`.
 */
export function recipeLineMassHintGrams(line: MassHintLine, scale: number): number | null {
  if (line.displayUnit !== "stk") return null;
  if (line.canonicalGrams != null) return line.canonicalGrams * scale;
  if (line.countedUnit == null && line.gramPerPiece != null && line.displayQuantity != null) {
    return line.displayQuantity * scale * line.gramPerPiece;
  }
  return null;
}

/** ml per volumenhet (norsk konvensjon). */
const VOL_FACTOR_ML: Record<string, number> = { ml: 1, ts: 5, ss: 15 };

/** Det KOMPLEMENTÆRE målet for ingredienslista (visjon-problem 5, Fase 6): vis både masse og volum. */
export interface ComplementaryAside {
  value: number;
  unit: "g" | "ml";
}

/**
 * «~X g»/«~X ml»-hint ved siden av en ingredienslinje – linjens motsatte mål, skalert med porsjonene,
 * så samme ingrediens kan ses som BÅDE masse og volum (visjon-problem 5):
 *  - `stk` → gram (samme som `recipeLineMassHintGrams`; ingen tetthet nødvendig).
 *  - volum (`ml`/`ts`/`ss`) → gram via tetthet.
 *  - masse (`g`) → volum (ml) via tetthet.
 * `null` når målet ikke kan beregnes (mangler tetthet/mengde). Rent og klientrygt (kun tall + type-import).
 */
export function recipeLineComplementaryAside(line: MassHintLine, scale: number): ComplementaryAside | null {
  const { displayUnit, displayQuantity, densityGramPerMl } = line;
  if (displayUnit === "stk") {
    const grams = recipeLineMassHintGrams(line, scale);
    return grams != null ? { value: grams, unit: "g" } : null;
  }
  if (displayQuantity == null || densityGramPerMl == null || densityGramPerMl <= 0) return null;
  if (displayUnit === "ml" || displayUnit === "ts" || displayUnit === "ss") {
    const ml = displayQuantity * (VOL_FACTOR_ML[displayUnit] ?? 1);
    return { value: ml * densityGramPerMl * scale, unit: "g" };
  }
  if (displayUnit === "g") {
    return { value: (displayQuantity / densityGramPerMl) * scale, unit: "ml" };
  }
  return null;
}
