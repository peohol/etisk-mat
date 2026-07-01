import type { SubstitutionRule } from "@etisk-mat/domain";

/*
 * Rene hjelpere for å styre brukerens GLOBALE ingrediens→ingrediens-bytteregler (ADR 0045/0146) i
 * konto-UI-en. Holdt adskilt fra kildebelagte linjesubstitusjoner (ADR 0124).
 *
 * En `SubstitutionRule` kan matche enten en hel KATEGORI (`fromCategory`, styres av demo-bryteren i
 * `PantryMatcher`) eller en bestemt ingrediens (`fromIngredientId`). Konto-UI-en styrer KUN de
 * ingrediens-spesifikke reglene («bytt alltid X → Y») og lar kategori-reglene være urørt, så de to
 * inngangene ikke overskriver hverandre.
 *
 * I UI-en modellerer vi hver ingrediens-regel som ett enkelt mål (fra → til). Skulle en eksisterende
 * regel ha flere alternativer (`toIngredientIds`), viser vi det første.
 */

/** En forenklet, UI-vennlig ingrediens→ingrediens-bytteregel. */
export interface IngredientSwap {
  fromIngredientId: string;
  toIngredientId: string;
}

/** Trekk ut de ingrediens-spesifikke byttereglene (i rekkefølge), som (fra → første mål). */
export function ingredientSwaps(rules: readonly SubstitutionRule[]): IngredientSwap[] {
  const swaps: IngredientSwap[] = [];
  for (const rule of rules) {
    if (rule.fromIngredientId === undefined) continue;
    const target = rule.toIngredientIds[0];
    if (target === undefined) continue;
    swaps.push({ fromIngredientId: rule.fromIngredientId, toIngredientId: target });
  }
  return swaps;
}

/**
 * Legg til (eller erstatt) en ingrediens→ingrediens-regel. Kategori-regler og andre ingrediens-regler
 * bevares. Ignorerer no-op-bytte (fra === til). En eksisterende regel for samme kildeingrediens
 * erstattes (ingen duplikater), og rekkefølgen bevares.
 */
export function addIngredientSwap(
  rules: readonly SubstitutionRule[],
  fromIngredientId: string,
  toIngredientId: string,
): SubstitutionRule[] {
  if (fromIngredientId === toIngredientId) return [...rules];
  const newRule: SubstitutionRule = { fromIngredientId, toIngredientIds: [toIngredientId] };
  let replaced = false;
  const next = rules.map((rule) => {
    if (rule.fromIngredientId === fromIngredientId) {
      replaced = true;
      return newRule;
    }
    return rule;
  });
  if (!replaced) next.push(newRule);
  return next;
}

/** Fjern ingrediens→ingrediens-regelen for en gitt kildeingrediens (kategori-regler urørt). */
export function removeIngredientSwap(
  rules: readonly SubstitutionRule[],
  fromIngredientId: string,
): SubstitutionRule[] {
  return rules.filter((rule) => rule.fromIngredientId !== fromIngredientId);
}
