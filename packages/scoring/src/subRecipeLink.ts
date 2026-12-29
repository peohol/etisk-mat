import type { Recipe } from "@etisk-mat/domain";
import { resolveIngredientMassGrams } from "./mass";
import { buildEffectiveRecipe, type FlattenContext } from "./subRecipeFlatten";
import { unresolvedWeightLines, type UnresolvedWeightLineRef } from "./unresolvedWeight";

/** Hvorfor en linje ikke kan kobles til en oppskrift. */
export type SubRecipeLinkProblem =
  | { reason: "not_found" | "draft" | "circular" | "no_weight" }
  /** Noe inne i underoppskriften mangler vekt, og må få det først. */
  | { reason: "missing_within"; missing: UnresolvedWeightLineRef[] };

export type SubRecipeLinkCheck =
  | {
      ok: true;
      /** Vekten av linjen i hovedoppskriften. */
      grams: number;
      /** Råvarene linjen blir byttet ut med i skårene, med vekten i hovedoppskriften. */
      components: { ingredientId: string; grams: number }[];
    }
  | ({ ok: false } & SubRecipeLinkProblem);

/** Viser oppskriften, direkte eller gjennom andre, til `targetId`? */
function refersTo(
  recipe: Recipe,
  targetId: string,
  recipesById: ReadonlyMap<string, Recipe>,
  seen = new Set<string>(),
): boolean {
  if (recipe.id === targetId) return true;
  if (seen.has(recipe.id)) return false;
  seen.add(recipe.id);
  return recipe.ingredients.some(({ subRecipeId }) => {
    if (subRecipeId === undefined) return false;
    // Retten selv er ofte ikke publisert ennå, og finnes da ikke blant oppskriftene som kan slås opp.
    if (subRecipeId === targetId) return true;
    const sub = recipesById.get(subRecipeId);
    return sub !== undefined && refersTo(sub, targetId, recipesById, seen);
  });
}

/**
 * Kan linjen kobles til underoppskriften (#758)? Den må finnes og ikke være et utkast, ikke vise tilbake til
 * retten selv, og gi linjen en vekt, så råvarene faktisk kommer med i skårene. Målt med samme utflating
 * som skåringen. Er underoppskriften holdt tilbake i siste kjøring, kan den likevel kobles: retten kommer
 * uansett ikke i katalogen før den er klar (`catalogReadiness`, #775). Ren funksjon.
 */
export function checkSubRecipeLink(
  recipe: Recipe,
  linePosition: number,
  subRecipeId: string,
  context: FlattenContext,
): SubRecipeLinkCheck {
  const subRecipe = context.recipesById.get(subRecipeId);
  if (subRecipe === undefined) return { ok: false, reason: "not_found" };
  if (subRecipe.status !== "published") return { ok: false, reason: "draft" };
  if (refersTo(subRecipe, recipe.id, context.recipesById)) return { ok: false, reason: "circular" };

  const line = recipe.ingredients[linePosition];
  if (line === undefined) return { ok: false, reason: "no_weight" };
  const linked: Recipe = { ...recipe, ingredients: [{ ...line, subRecipeId }] };
  const missing = unresolvedWeightLines(linked, context).filter(
    (item) => item.subRecipeId !== undefined && item.uncounted === undefined,
  );
  if (missing.length > 0) return { ok: false, reason: "missing_within", missing };
  const { effectiveRecipe, expansions } = buildEffectiveRecipe(linked, context);
  const expansion = expansions.find((item) => item.subRecipeId === subRecipeId);
  if (expansion === undefined) return { ok: false, reason: "no_weight" };
  return {
    ok: true,
    grams: expansion.parentLineGrams,
    components: effectiveRecipe.ingredients.flatMap((item) => {
      const ingredient = context.ingredientsById.get(item.ingredientId);
      const mass = ingredient && resolveIngredientMassGrams(item, ingredient);
      return mass?.grams !== undefined
        ? [{ ingredientId: item.ingredientId, grams: mass.grams }]
        : [];
    }),
  };
}
