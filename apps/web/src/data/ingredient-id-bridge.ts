// Nettsidens ene ingrediensidentitet (#608): fil-id-en fra korpuset eller pipeline-utkastet. Databasens
// UUID er bare lagring. Reglene bor i `createIngredientIdentity` (domain); her får de de kjente id-ene.
import { exampleIngredientIdToMatvaretabellenId } from "@etisk-mat/example-data";
import {
  canonicalizeIngredientRows,
  createIngredientIdentity,
  type IngredientIdentity,
} from "@etisk-mat/domain";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { loadPipelineReference } from "@/data/pipeline-reference";

const toDatabaseId = createFixtureIdToUuidMapper();

/** Identiteten over korpuset og de gitte pipeline-utkastene. */
export function ingredientIdentityWithDrafts(draftIds: readonly string[]): IngredientIdentity {
  return createIngredientIdentity({
    fileIds: [...matvaretabellenImport.ingredients.map((ingredient) => ingredient.id), ...draftIds],
    toDatabaseId,
    synonyms: exampleIngredientIdToMatvaretabellenId,
  });
}

/** Identiteten for denne utgaven av appen: korpuset og de committede utkastene. */
export const ingredientIdentity: IngredientIdentity = ingredientIdentityWithDrafts(
  loadPipelineReference().ingredientDrafts.map((draft) => draft.id),
);

/**
 * Den ene id-en til ingrediensen, uansett om `id` er en fil-id, en eldre id eller databasens UUID. Brukes
 * også når noe skal lagres, så en side som har stått åpen siden en eldre utgave, ikke lagrer på UUID-en.
 */
export function canonicalIngredientId(id: string): string {
  return ingredientIdentity.canonicalId(id.trim());
}

/** Id-en ingrediensen har i databasetabeller med `uuid`-kolonne (`ingredients`, `favorites` …). */
export function resolveIngredientStorageId(id: string): string {
  return ingredientIdentity.databaseId(id);
}

/** Lagrede rader lest på den ene ingrediens-id-en; en rad på fil-id-en går foran en eldre UUID-rad. */
export function onCanonicalIngredientId<T extends { ingredientId: string }>(
  rows: readonly T[],
  discriminator?: (row: T) => string,
): T[] {
  return canonicalizeIngredientRows(rows, ingredientIdentity, discriminator);
}

/**
 * Fjerner det som er lagret for ingrediensen, også en eldre rad på databasens UUID. Uten det ville et
 * eldre valg dukket opp igjen når raden på fil-id-en er borte.
 */
export async function deleteOnAllIds(
  id: string,
  remove: (storedId: string) => Promise<unknown>,
): Promise<void> {
  const canonical = canonicalIngredientId(id);
  for (const storedId of new Set([canonical, resolveIngredientStorageId(canonical)])) {
    await remove(storedId);
  }
}
