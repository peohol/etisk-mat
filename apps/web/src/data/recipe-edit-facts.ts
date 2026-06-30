// Omregningsfakta per ingrediens (tetthet/standardvekt/delenhet-vekt) for redigeringsflaten (ADR 0132).
// Bygges fra korpuset (Matvaretabellen + pipeline-utkast). Brukt av server-action OG editor-siden til å
// avgjøre hvilke enheter som er oppløsbare til masse (Codex P2) og til å re-regne kanonisk mengde.
//
// Merk: aktive datalån (ADR 0131) kan tilføre tetthet for enkelte ingredienser; her brukes det STATISKE
// korpuset, så en låne-tetthet regnes konservativt som «ikke oppløsbar» (sendes til agent) inntil
// redigeringen ev. utvides til DB∪seed. Trygt: ingen stille tap, kun strengere gate.

import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { loadPublishedPipelineData } from "@/data/published-recipes";
import type { IngredientEditFacts } from "@/data/recipe-edit-apply";

export const editFactsByIngredientId: ReadonlyMap<string, IngredientEditFacts> = new Map(
  [...matvaretabellenImport.ingredients, ...loadPublishedPipelineData().ingredientDrafts].map(
    (ingredient) => [
      ingredient.id,
      {
        ...(ingredient.densityGramPerMl !== undefined
          ? { densityGramPerMl: ingredient.densityGramPerMl }
          : {}),
        ...(ingredient.gramPerPiece !== undefined ? { gramPerPiece: ingredient.gramPerPiece } : {}),
        ...(ingredient.gramPerCountedUnit !== undefined
          ? { gramPerCountedUnit: ingredient.gramPerCountedUnit }
          : {}),
      } satisfies IngredientEditFacts,
    ],
  ),
);
