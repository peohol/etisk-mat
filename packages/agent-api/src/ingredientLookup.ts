import {
  createIngredientIdentity,
  type Ingredient,
  type IngredientIdentity,
} from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import type { AgentApiPorts } from "./ports";

/**
 * Oppslag på den ene ingrediens-id-en i agent-API-et (#608). Agentene ser alltid den samme id-en som i
 * hull, oppgaver og på nettsiden (`ing-mvt-dill`). Innholdet leses fra databasen, der raden har en UUID;
 * den vises som `databaseId` og godtas i oppslag, men er aldri ingrediensens id.
 */

/** Korpuset alene: brukes der kalleren ikke kjenner pipeline-utkastene (f.eks. CLI). */
export const corpusIngredientIdentity: IngredientIdentity = createIngredientIdentity({
  fileIds: matvaretabellenImport.ingredients.map((ingredient) => ingredient.id),
  toDatabaseId: createFixtureIdToUuidMapper(),
});

const identityOf = (ports: AgentApiPorts) => ports.ingredientIdentity ?? corpusIngredientIdentity;

/** Id-en agentene skal bruke for en ingrediens lest fra databasen. */
export function ingredientIdFor(
  ports: AgentApiPorts,
  row: Pick<Ingredient, "id" | "slug">,
): string {
  return identityOf(ports).canonicalIdForRow(row);
}

/** Id-en agentene skal bruke for en ingrediens-id i en oppskriftslinje (fil-id eller database-id). */
export function canonicalIngredientIdFor(ports: AgentApiPorts, id: string): string {
  return identityOf(ports).canonicalId(id);
}

/** Databasens id for en ingrediens-id (fil-id eller database-id). */
export function databaseIngredientIdFor(ports: AgentApiPorts, id: string): string {
  return identityOf(ports).databaseId(id);
}

/** Alle nøkler en ingrediens kan være omtalt med i regler og oppgaver: id, database-id og slug. */
export function ingredientKeys(
  ports: AgentApiPorts,
  row: Pick<Ingredient, "id" | "slug">,
): string[] {
  return [...new Set([ingredientIdFor(ports, row), row.id, row.slug])];
}

/** Ingrediensen en id (fil-id eller database-id) eller slug peker på. Id går foran slug. */
export function findIngredient<T extends Pick<Ingredient, "id" | "slug">>(
  ports: AgentApiPorts,
  ingredients: readonly T[],
  ...keys: string[]
): T | undefined {
  const identity = identityOf(ports);
  const ids = new Set(keys.flatMap((key) => [key, identity.databaseId(key)]));
  const slugs = new Set(keys);
  return (
    ingredients.find((ingredient) => ids.has(ingredient.id)) ??
    ingredients.find((ingredient) => slugs.has(ingredient.slug))
  );
}
