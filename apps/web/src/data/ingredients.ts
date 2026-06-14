// Ingrediens-katalogen for app-laget = ingrediensene i de PUBLISERTE oppskriftene (ADR 0070/0071).
// Avledet fra pipeline-køen i `published-ingredients.ts`, slik at "Ingredienser"-modulen, søket og
// favoritt-laget alltid er i perfekt samsvar med oppskriftene (ingen testingredienser uten en
// publisert oppskrift). Eksempelingrediensene bor fortsatt i @etisk-mat/example-data (dev-seeden),
// men er ikke lenger en del av appens ingrediensvisning.
import type { IngredientAlias } from "@etisk-mat/domain";
import {
  aliasesFor as exampleAliasesFor,
  exampleIngredientAliases,
  exampleIngredientIdToMatvaretabellenId,
} from "@etisk-mat/example-data";

export { publishedIngredients as ingredients } from "@/data/published-ingredients";

// Råliste over synonymer (eksempeldataenes alias). Beholdt for bakoverkompatibilitet.
export { exampleIngredientAliases as ingredientAliases };

// Katalog-id (Matvaretabellen) → eksempel-id, så synonymene som er registrert på eksempel-id-ene
// (f.eks. «Gulrøtter» på ing-gulrot) fortsatt gjelder for katalog-ingrediensene (ing-mvt-gulrot)
// etter at katalogen byttet til Matvaretabellen-id-er.
const exampleIdByCatalogueId = new Map<string, string>(
  Object.entries(exampleIngredientIdToMatvaretabellenId).map(([exampleId, catalogueId]) => [
    catalogueId,
    exampleId,
  ]),
);

/**
 * Synonymer for en ingrediens. Aliasene bor fortsatt i @etisk-mat/example-data, keyet på eksempel-
 * id-ene; her mappes de over til katalog-id-ene slik at synonymene fortsatt vises på kort/detalj og
 * virker i søk. For katalog-ingredienser uten registrert alias returneres en tom liste.
 */
export function aliasesFor(ingredientId: string): IngredientAlias[] {
  const direct = exampleAliasesFor(ingredientId);
  if (direct.length > 0) return direct;
  const exampleId = exampleIdByCatalogueId.get(ingredientId);
  if (exampleId === undefined) return [];
  // Re-key til katalog-id-en, så `ingredientId` er konsistent for konsumenter som leser feltet.
  return exampleAliasesFor(exampleId).map((alias) => ({ ...alias, ingredientId }));
}
