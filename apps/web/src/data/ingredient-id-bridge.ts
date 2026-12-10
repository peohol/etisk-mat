// Id-bro for ingredienser: databasen lagrer hver kjent ingrediens på en deterministisk UUIDv5 av fil-id-en
// (ADR 0025/0049), mens skåring, lån og korpus bruker fil-id-en («ing-mvt-tofu», «ing-bonnespirer»).
// UUIDv5 kan ikke reverseres, så vi inverterer mappingen over alle KJENTE fil-id-er: Matvaretabellen-
// korpuset og pipeline-utkastene. Samme metode som oppskriftsbroen (`recipe-id-bridge.ts`).
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { loadPipelineReference } from "@/data/published-recipes";

/** Fil-id → database-id (UUIDv5, samme som importen). En UUID returneres uendret. */
export const ingredientDbIdForFileId = createFixtureIdToUuidMapper();

let knownFileIds: readonly string[] | undefined;
let fileIdByDbId: ReadonlyMap<string, string> | undefined;

/** Alle kjente fil-id-er: korpuset og pipeline-utkastene (statisk data, beregnes én gang). */
export function knownIngredientFileIds(): readonly string[] {
  knownFileIds ??= [
    ...new Set([
      ...matvaretabellenImport.ingredients.map((ingredient) => ingredient.id),
      ...loadPipelineReference().ingredientDrafts.map((ingredient) => ingredient.id),
    ]),
  ];
  return knownFileIds;
}

/** Fil-id-en for en database-id, eller undefined når id-en ikke hører til en kjent ingrediens. */
export function ingredientFileIdForDbId(dbId: string): string | undefined {
  fileIdByDbId ??= new Map(knownIngredientFileIds().map((id) => [ingredientDbIdForFileId(id), id]));
  return fileIdByDbId.get(dbId);
}
