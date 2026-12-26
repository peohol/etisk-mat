import type { AgentApiPorts } from "./ports";

/**
 * Søkeord for ingrediensene (#638): ord som bare finner egnede varer i butikkene, som «rødvinseddik» for
 * vineddik. De brukes bare i prissøket. Ekte synonymer («cayennepepper») ligger i aliasregisteret
 * (`ingredient_aliases`), som også brukes når ingredienser kobles sammen.
 */
export interface IngredientSearchTerm {
  /** Databasens ingrediens-id, som i aliasregisteret. */
  ingredientId: string;
  term: string;
}

export interface IngredientNamePort {
  listSearchTerms(): Promise<IngredientSearchTerm[]>;
}

/** Søkeordene for én ingrediens. En lesefeil skal ikke velte oppslaget rundt, så den gir tom liste. */
export async function searchTermsFor(ports: AgentApiPorts, databaseId: string): Promise<string[]> {
  try {
    const terms = (await ports.ingredientNames?.listSearchTerms()) ?? [];
    return terms.filter((row) => row.ingredientId === databaseId).map((row) => row.term);
  } catch {
    return [];
  }
}
