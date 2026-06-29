// Deklarativt datalån mellom ingredienser (ADR 0130) for web-laget. Én kilde til sannhet: utvider det
// kuraterte registeret (`INGREDIENT_DATA_BORROWS`) mot Matvaretabellen-korpuset til konkrete lånte
// næringsbevis + tetthet, og tilbyr hjelpere som oppskrifts- og ingredienssidene deler. Kun næring +
// tetthet (IKKE miljø/dyrevelferd). Samme rene kjerne (`expandIngredientDataBorrows`) brukes i worker.

import type { EvidenceItem, Ingredient } from "@etisk-mat/domain";
import { expandIngredientDataBorrows } from "@etisk-mat/domain";
import { matvaretabellenImport, INGREDIENT_DATA_BORROWS } from "@etisk-mat/matvaretabellen";

/** Deterministisk tidsstempel for de genererte lånte bevisene (rene datalån; ingen henting). */
const BORROW_TS = "2026-06-29T00:00:00.000Z";

/** Utlånernes `health`-bevis (per 100 g) per korpus-ingrediens-id. */
const lenderHealthEvidenceById = (() => {
  const map = new Map<string, EvidenceItem[]>();
  for (const item of matvaretabellenImport.evidence as EvidenceItem[]) {
    if (item.subjectType !== "ingredient" || item.dimension !== "health" || !item.subjectId) {
      continue;
    }
    const list = map.get(item.subjectId) ?? [];
    list.push(item);
    map.set(item.subjectId, list);
  }
  return map;
})();

const corpusIngredientById = new Map(
  matvaretabellenImport.ingredients.map((ingredient) => [ingredient.id, ingredient] as const),
);

const expanded = expandIngredientDataBorrows(INGREDIENT_DATA_BORROWS, {
  lenderEvidenceById: lenderHealthEvidenceById,
  lenderDensityById: new Map(
    matvaretabellenImport.ingredients.map((i) => [i.id, i.densityGramPerMl] as const),
  ),
  now: BORROW_TS,
});

/** Lånte næringsbevis per låntaker-id (union-es inn der næring konsumeres). */
export const borrowedHealthEvidenceByIngredientId = expanded.borrowedEvidenceByIngredientId;

/** Lånt tetthet per låntaker-id (brukes når låntakeren selv mangler tetthet). */
export const borrowedDensityByIngredientId = expanded.borrowedDensityByIngredientId;

const borrowByIngredientId = new Map(
  INGREDIENT_DATA_BORROWS.map((borrow) => [borrow.ingredientId, borrow] as const),
);

/**
 * Setter lånt tetthet på en ingrediens som selv mangler den (ADR 0130), slik at masselaget og
 * visningen får riktige gram. No-op for ingredienser med egen tetthet eller uten lån.
 */
export function applyBorrowedDensity(ingredient: Ingredient): Ingredient {
  if (ingredient.densityGramPerMl !== undefined) return ingredient;
  const borrowed = borrowedDensityByIngredientId.get(ingredient.id);
  return borrowed ? { ...ingredient, densityGramPerMl: borrowed.value } : ingredient;
}

/** Henvisning til en utlåner-ingrediens (for kildelenke på ingredienssiden). */
export interface BorrowLender {
  id: string;
  name: string;
  slug: string;
}

/** «Lånt fra X»-info: hvilken ingrediens næring/tetthet faktisk ble lånt fra (ADR 0130). */
export interface IngredientDataBorrowInfo {
  nutritionFrom?: BorrowLender;
  densityFrom?: BorrowLender;
}

function lenderInfo(lenderId: string | undefined): BorrowLender | undefined {
  if (lenderId === undefined) return undefined;
  const lender = corpusIngredientById.get(lenderId);
  if (lender === undefined) return undefined;
  return { id: lender.id, name: lender.canonicalName, slug: lender.slug };
}

/**
 * «Lånt fra X»-info for en ingrediens, eller `null` når ingenting ble lånt. Basert på hva som FAKTISK
 * ble lånt (medlemskap i de utvidede låne-oppslagene), ikke på registeret alene – så forklaringen
 * stemmer med dataene som vises, uavhengig av hvor den lånte tettheten settes.
 */
export function borrowInfoFor(ingredientId: string): IngredientDataBorrowInfo | null {
  const declaration = borrowByIngredientId.get(ingredientId);
  if (declaration === undefined) return null;
  const nutritionFrom =
    (borrowedHealthEvidenceByIngredientId.get(ingredientId) ?? []).length > 0
      ? lenderInfo(declaration.nutritionFromId)
      : undefined;
  const densityFrom = borrowedDensityByIngredientId.has(ingredientId)
    ? lenderInfo(declaration.densityFromId)
    : undefined;
  if (nutritionFrom === undefined && densityFrom === undefined) return null;
  return {
    ...(nutritionFrom ? { nutritionFrom } : {}),
    ...(densityFrom ? { densityFrom } : {}),
  };
}
