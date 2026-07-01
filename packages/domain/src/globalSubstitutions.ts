import type { IngredientCategory } from "./ingredient";
import { EMPTY_INGREDIENT_PREFERENCES, type SubstitutionRule } from "./ingredientPreferences";

/**
 * Anvendelse av GLOBALE brukerpreferanser for substitusjon (ADR 0045/0146) på en konkret oppskrift.
 *
 * Brukeren sier «bytt ALLTID X → Y for meg» (en `SubstitutionRule` i `IngredientPreferences`), og
 * denne rene kjernen avgjør hvilke bytter som skal ANVENDES på oppskriftens linjer – for visning i
 * ingredienslista og cook-modusens «finn frem»-liste.
 *
 * DISTINKT fra de KILDEBELAGTE linjesubstitusjonene (`IngredientSubstitution`, ADR 0124): dette er
 * brukerens EGET valg, uten kilde/confidence, og skal aldri merkes som kildebelagt. Kjernen bærer
 * derfor ingen kilde og produserer ingen tall – den kartlegger bare ingrediens-id → ingrediens-id.
 *
 * Til forskjell fra `matchRecipesByPantry` (ADR 0045) stilles INGEN tilgjengelighets-krav: en global
 * preferanse anvendes alltid når den matcher (brukeren har bedt om «bytt alltid»).
 */

/** Minimal linje-form kjernen trenger (posisjon bæres av indeksen i lista). */
export interface SubstitutableLine {
  ingredientId: string;
  category?: IngredientCategory | undefined;
}

/** Ett anvendt globalt bytte på en bestemt linje. */
export interface AppliedGlobalSubstitution {
  /** 0-basert indeks i linjelista (posisjonsstabil). */
  lineIndex: number;
  /** Kildeingrediensen på linjen. */
  fromIngredientId: string;
  /** Ingrediensen brukeren alltid bytter til. */
  toIngredientId: string;
  /** True hvis regelen matchet på KATEGORI (ikke en eksakt ingrediens). */
  viaCategory: boolean;
}

/** Første alternativ som er forskjellig fra kilden (unngår no-op selv-bytte). */
function firstDistinctTarget(rule: SubstitutionRule, fromIngredientId: string): string | undefined {
  return rule.toIngredientIds.find((id) => id !== fromIngredientId);
}

/**
 * Finn den anvendte regelen for én linje. Eksakt ingrediens-regel (`fromIngredientId`) vinner over en
 * kategori-regel (`fromCategory`); innen samme type vinner første regel i rekkefølgen.
 */
function resolveLineSubstitution(
  ingredientId: string,
  category: IngredientCategory | undefined,
  rules: readonly SubstitutionRule[],
): { toIngredientId: string; viaCategory: boolean } | undefined {
  // 1) Eksakt ingrediens-regel har presedens.
  for (const rule of rules) {
    if (rule.fromIngredientId !== ingredientId) continue;
    const target = firstDistinctTarget(rule, ingredientId);
    if (target !== undefined) return { toIngredientId: target, viaCategory: false };
  }
  // 2) Ellers en kategori-regel.
  if (category !== undefined) {
    for (const rule of rules) {
      if (rule.fromCategory !== category) continue;
      const target = firstDistinctTarget(rule, ingredientId);
      if (target !== undefined) return { toIngredientId: target, viaCategory: true };
    }
  }
  return undefined;
}

/**
 * Anvend brukerens globale bytteregler på en oppskrifts linjer. Returnerer én oppføring per linje som
 * faktisk byttes, i linjerekkefølge. Linjer uten et matchende bytte utelates.
 */
export function applyGlobalSubstitutions(args: {
  lines: readonly SubstitutableLine[];
  substitutions?: readonly SubstitutionRule[] | undefined;
}): AppliedGlobalSubstitution[] {
  const rules = args.substitutions ?? EMPTY_INGREDIENT_PREFERENCES.substitutions;
  if (rules.length === 0) return [];

  const applied: AppliedGlobalSubstitution[] = [];
  args.lines.forEach((line, lineIndex) => {
    const match = resolveLineSubstitution(line.ingredientId, line.category, rules);
    if (match === undefined) return;
    applied.push({
      lineIndex,
      fromIngredientId: line.ingredientId,
      toIngredientId: match.toIngredientId,
      viaCategory: match.viaCategory,
    });
  });
  return applied;
}
