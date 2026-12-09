// Felles masse-oppslag for agentflyten (pris og standardporsjon): samme deterministiske kilder som
// pipelinen (Matvaretabellen, ellers FAO/INFOODS). Aldri fra en LLM (prinsipp 9).
import { resolveIngredientMassFacts } from "@etisk-mat/matvaretabellen";

/** Brukes bare i bevisene oppslaget bygger; tallene er de samme uansett tidspunkt. */
const MASS_FACTS_RETRIEVED_AT = "2026-06-15T00:00:00.000Z";

export function lookupMassFacts(ingredientId: string, name: string) {
  return resolveIngredientMassFacts(ingredientId, name, MASS_FACTS_RETRIEVED_AT);
}
