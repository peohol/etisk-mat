import { cache } from "react";
import { menuFactsBasis, type Recipe, type RecipeMenuFacts } from "@etisk-mat/domain";
import { createSupabaseRecipeMenuFactsPort } from "@etisk-mat/agent-api";
import { createSupabaseAdminClient } from "./admin";

/** De godkjente opplysningene per oppskrift (`recipe_menu_facts`), med versjonen de gjelder. Tom når de ikke kan leses. */
const loadApproved = cache(
  async (): Promise<ReadonlyMap<string, { facts: RecipeMenuFacts; basis: string }>> => {
    const client = createSupabaseAdminClient();
    if (!client) return new Map();
    try {
      const rows = await createSupabaseRecipeMenuFactsPort(client).listApproved();
      return new Map(rows.map(({ recipeId, facts, basis }) => [recipeId, { facts, basis }]));
    } catch (error) {
      // Opplysningene er et tillegg. Uten dem vises tiden som ukjent, og resten av siden virker.
      console.error("[menu-facts] kunne ikke leses:", error);
      return new Map();
    }
  },
);

/**
 * Opplysningene som gjelder disse oppskriftene, per id. Oppskriftene må være slik leseren får dem, med
 * redaktørendringene. Er en oppskrift endret siden vurderingen, er den ikke med.
 */
export async function loadMenuFactsFor(
  recipes: readonly Recipe[],
): Promise<ReadonlyMap<string, RecipeMenuFacts>> {
  const approved = await loadApproved();
  if (approved.size === 0) return new Map();
  return new Map(
    recipes.flatMap((recipe) => {
      const row = approved.get(recipe.externalId ?? recipe.id);
      return row && row.basis === menuFactsBasis(recipe) ? [[recipe.id, row.facts] as const] : [];
    }),
  );
}
