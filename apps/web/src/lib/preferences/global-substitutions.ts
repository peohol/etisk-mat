import { applyGlobalSubstitutions, type SubstitutableLine } from "@etisk-mat/domain";
import type { SubstitutionRule } from "@etisk-mat/domain";

/*
 * Anvendelse av brukerens GLOBALE bytteregler (ADR 0045/0146) på en oppskrifts linjer, klar for
 * visning. Bygger på den rene domenekjernen `applyGlobalSubstitutions` og løser opp mål-ingrediensens
 * lesbare navn mot korpuset. Brukes per forespørsel i oppskrifts- og cook-visningen.
 *
 * Dette er BRUKERVALG, ikke kildebelagte påstander (holdes adskilt fra ADR 0124-linjesubstitusjonene).
 */

/** Et anvendt globalt bytte klart for visning (mål-navn oppslått). */
export interface GlobalSubstitutionView {
  toIngredientId: string;
  toName: string;
  /** True hvis regelen matchet på kategori (ikke en eksakt ingrediens). */
  viaCategory: boolean;
}

/**
 * Ren resolver: bygger en `lineIndex` → anvendt globalt bytte-map for én oppskrift. `resolveName`
 * slår opp et lesbart navn for mål-ingrediensens id (fallback til id-en selv).
 */
export function resolveGlobalSubstitutions(
  lines: readonly SubstitutableLine[],
  substitutions: readonly SubstitutionRule[] | undefined,
  resolveName: (ingredientId: string) => string,
): Map<number, GlobalSubstitutionView> {
  const byLine = new Map<number, GlobalSubstitutionView>();
  for (const applied of applyGlobalSubstitutions({ lines, substitutions })) {
    byLine.set(applied.lineIndex, {
      toIngredientId: applied.toIngredientId,
      toName: resolveName(applied.toIngredientId),
      viaCategory: applied.viaCategory,
    });
  }
  return byLine;
}

/**
 * Fest anvendte globale bytter på en linjeliste (per posisjon). Rent additivt: linjer uten et bytte
 * er uendret, og et eventuelt tidligere `globalSubstitution` fjernes for linjer uten treff.
 */
export function withGlobalSubstitutions<T extends { globalSubstitution?: GlobalSubstitutionView }>(
  lines: readonly T[],
  byLine: ReadonlyMap<number, GlobalSubstitutionView>,
): T[] {
  return lines.map((line, index) => {
    const applied = byLine.get(index);
    const { globalSubstitution: _drop, ...rest } = line;
    return (applied !== undefined ? { ...rest, globalSubstitution: applied } : rest) as T;
  });
}
