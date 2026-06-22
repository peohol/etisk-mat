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
