import "server-only";
import type { DisplayUnit, Recipe } from "@etisk-mat/domain";
import { lineFoodName, planOverrideUndo } from "@etisk-mat/domain";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { loadPipelineReference } from "@/data/published-recipes";
import {
  isUnitUsableForLine,
  resolvableUnitsForLine,
  resolvableUnitsForNewLine,
} from "@/data/recipe-edit-apply";
import { editFactsByIngredientId, nameByIngredientId } from "@/data/recipe-edit-facts";
import { recipeEditFingerprint } from "@/data/recipe-edit-baseline";
import { servingsInfo } from "@/lib/format-servings";
import { resolveGuidedSteps } from "@/lib/guided-steps";
import { getRecipeOverrideRepository } from "@/lib/supabase/recipe-override";
import { loadOverrideAuditForRecipe } from "@/lib/supabase/recipe-override-audit";
import { loadRecipeAdminStates } from "@/lib/supabase/recipe-admin-state";
import { loadSubstitutionsForRecipe } from "@/lib/supabase/ingredient-substitution";
import type {
  AdminCorpusItem,
  AdminSubstitutionView,
  RecipeAdminData,
  RecipeAdminTarget,
} from "@/components/recipe-admin/types";

/*
 * Bygger admin-dataene for redigeringsflaten på oppskriftssiden (ADR 0152). Kalles KUN når
 * betrakteren er admin – vanlige besøkende får aldri disse dataene i sidesvaret.
 */

/** Søkbart korpus (Matvaretabellen + pipeline-utkast), deduplisert på navn, norsk-sortert. */
const adminCorpus: AdminCorpusItem[] = (() => {
  const byName = new Map<string, AdminCorpusItem>();
  for (const ingredient of [
    ...matvaretabellenImport.ingredients,
    ...loadPipelineReference().ingredientDrafts,
  ]) {
    if (byName.has(ingredient.canonicalName)) continue;
    const units = resolvableUnitsForNewLine(editFactsByIngredientId.get(ingredient.id) ?? {});
    if (units.length === 0) continue;
    byName.set(ingredient.canonicalName, {
      id: ingredient.id,
      name: ingredient.canonicalName,
      units,
    });
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, "nb"));
})();

const mapRecipeId = createFixtureIdToUuidMapper();

/** Lagrede byttealternativer for oppskriften, med oppslåtte navn. Tom liste ved feil/uten DB. */
async function loadAdminSubstitutionViews(recipeId: string): Promise<AdminSubstitutionView[]> {
  try {
    const substitutions = await loadSubstitutionsForRecipe(mapRecipeId(recipeId));
    return substitutions.map((substitution) => ({
      id: substitution.id,
      position: substitution.recipeIngredientPosition,
      alternatives: substitution.alternatives.map((alternative) => ({
        ingredientId: alternative.ingredientId,
        name: nameByIngredientId.get(alternative.ingredientId) ?? alternative.ingredientId,
        ...(alternative.ratio !== undefined ? { ratio: alternative.ratio } : {}),
        ...(alternative.note !== undefined ? { note: alternative.note } : {}),
      })),
      ...(substitution.rationale !== undefined ? { rationale: substitution.rationale } : {}),
    }));
  } catch {
    return [];
  }
}

/**
 * Admin-dataene for én oppskrift (den GJELDENDE tilstanden – overlegg er allerede anvendt i
 * `publishedRecipes()`). `recipe` er den rå oppskriften siden allerede har hentet.
 *
 * `target` (ADR 0160): for en pipeline-KANDIDAT bygges de samme dataene fra kandidatens
 * (overlegg-anvendte) oppskrift, men uten de publisert-avhengige delene: byttealternativer og
 * skjul/vis-tilstand hopper vi over (de forutsetter en publisert DB-oppskrift).
 */
export async function buildRecipeAdminData(
  recipe: Recipe,
  target: RecipeAdminTarget = { kind: "published" },
): Promise<RecipeAdminData> {
  const isCandidate = target.kind === "candidate";
  const [substitutions, adminStates, auditEntries] = await Promise.all([
    isCandidate ? Promise.resolve([]) : loadAdminSubstitutionViews(recipe.id),
    isCandidate ? Promise.resolve([]) : loadRecipeAdminStates(),
    loadOverrideAuditForRecipe(recipe.id),
  ]);

  const adminState = adminStates.find((state) => state.recipeSlug === recipe.slug);
  const overrideRepo = getRecipeOverrideRepository();
  const existingOverride = overrideRepo
    ? await overrideRepo.findByRecipeId(recipe.id).catch(() => null)
    : null;
  const canUndo =
    planOverrideUndo(
      auditEntries,
      existingOverride
        ? {
            ingredients: existingOverride.ingredients,
            ...(existingOverride.presentation
              ? { presentation: existingOverride.presentation }
              : {}),
          }
        : null,
    ) !== null;

  const steps = resolveGuidedSteps(recipe);
  return {
    target,
    baseFingerprint: recipeEditFingerprint(recipe, steps),
    recipeId: recipe.id,
    slug: recipe.slug,
    title: recipe.title,
    description: recipe.description ?? "",
    ...servingsInfo(recipe),
    totalTimeMinutes: recipe.totalTimeMinutes ?? null,
    lines: recipe.ingredients.map((line, position) => {
      const facts = editFactsByIngredientId.get(line.ingredientId) ?? {};
      const units: DisplayUnit[] =
        line.countedUnit !== undefined
          ? isUnitUsableForLine("stk", facts, line)
            ? ["stk"]
            : []
          : resolvableUnitsForLine(facts, line);
      return {
        position,
        ingredientId: line.ingredientId,
        name: lineFoodName(line, nameByIngredientId.get(line.ingredientId) ?? line.ingredientId),
        ...(line.displayQuantity !== undefined ? { displayQuantity: line.displayQuantity } : {}),
        ...(line.displayUnit !== undefined ? { displayUnit: line.displayUnit } : {}),
        ...(line.countedUnit !== undefined ? { countedUnit: line.countedUnit } : {}),
        unspecified: line.unspecifiedQuantity === true,
        ...(line.note !== undefined ? { note: line.note } : {}),
        ...(line.section !== undefined ? { section: line.section } : {}),
        units,
      };
    }),
    steps,
    equipment: [...recipe.equipment],
    corpus: adminCorpus,
    substitutions,
    visibility:
      adminState?.state === "deleted"
        ? "deleted"
        : adminState?.state === "hidden"
          ? "hidden"
          : "visible",
    ...(adminState?.state === "hidden" ? { hiddenAt: adminState.updatedAt } : {}),
    ...(adminState?.state === "hidden" && adminState.note ? { hiddenNote: adminState.note } : {}),
    canUndo,
  };
}
