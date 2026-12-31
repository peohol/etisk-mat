// Omregningsfakta per ingrediens (tetthet/standardvekt/delenhet-vekt) for redigeringsflaten (ADR 0132).
// Bygges fra korpuset (Matvaretabellen + pipeline-utkast). Brukt av server-action OG editor-siden til å
// avgjøre hvilke enheter som er oppløsbare til masse (Codex P2) og til å re-regne kanonisk mengde.
//
// Merk: aktive datalån (ADR 0131) kan tilføre tetthet for enkelte ingredienser; her brukes det STATISKE
// korpuset, så en låne-tetthet regnes konservativt som «ikke oppløsbar» (sendes til agent) inntil
// redigeringen ev. utvides til DB∪seed. Trygt: ingen stille tap, kun strengere gate.

import { matvaretabellenImport, withReserveWeights } from "@etisk-mat/matvaretabellen";
import { loadPipelineReference } from "@/data/published-recipes";
import type { IngredientEditFacts } from "@/data/recipe-edit-apply";

const corpusIngredients = [
  ...matvaretabellenImport.ingredients,
  ...loadPipelineReference().ingredientDrafts,
].map((ingredient) => withReserveWeights(ingredient.canonicalName, ingredient));

/** Kanonisk navn per korpus-ingrediens-id – for å gjengi ingredienslinjer med vanlige navn i editoren. */
export const nameByIngredientId: ReadonlyMap<string, string> = new Map(
  corpusIngredients.map((ingredient) => [ingredient.id, ingredient.canonicalName]),
);

export const editFactsByIngredientId: ReadonlyMap<string, IngredientEditFacts> = new Map(
  corpusIngredients.map((ingredient) => [
    ingredient.id,
    {
      ...(ingredient.densityGramPerMl !== undefined
        ? { densityGramPerMl: ingredient.densityGramPerMl }
        : {}),
      ...(ingredient.gramPerPiece !== undefined ? { gramPerPiece: ingredient.gramPerPiece } : {}),
      ...(ingredient.gramPerPieceBySize !== undefined
        ? { gramPerPieceBySize: ingredient.gramPerPieceBySize }
        : {}),
      ...(ingredient.variantWeights !== undefined
        ? { variantWeights: ingredient.variantWeights }
        : {}),
      ...(ingredient.gramPerCountedUnit !== undefined
        ? { gramPerCountedUnit: ingredient.gramPerCountedUnit }
        : {}),
    } satisfies IngredientEditFacts,
  ]),
);
