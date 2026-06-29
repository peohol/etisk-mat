"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  classifyRecipeEdit,
  type DisplayUnit,
  type RecipeEditChange,
  type RecipeEditContext,
} from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getRecipeOverrideRepository } from "@/lib/supabase/recipe-override";
import { loadPublishedPipelineData } from "@/data/published-recipes";
import { publishedRecipes } from "@/lib/recipe-data";
import { buildOverrideIngredients, type LineEditState } from "@/data/recipe-edit-apply";

const DISPLAY_UNITS = new Set<DisplayUnit>(["g", "ml", "ts", "ss", "stk"]);

/** Standardvekt (gram per stk) per ingrediens-id, for stk→g-omregning ved redigering. */
const gramPerPieceByIngredientId = new Map<string, number>(
  [...matvaretabellenImport.ingredients, ...loadPublishedPipelineData().ingredientDrafts].flatMap(
    (ingredient) =>
      ingredient.gramPerPiece !== undefined
        ? ([[ingredient.id, ingredient.gramPerPiece]] as const satisfies [string, number][])
        : [],
  ),
);

/**
 * Effektuerer admins mengde-/enhetsendringer + linjefjerninger på en publisert oppskrift (ADR 0132,
 * slice 4a). Klassifiserer deterministisk: kan alt utføres umiddelbart, skrives et `recipe_overrides`-
 * overlegg (visningen regner skår på nytt – admin overstyrer aldri skår). Krever en endring som agenten
 * må se på (f.eks. fjerning av en ingrediens et steg bruker), holdes redigeringen tilbake til
 * agent-sporet kobles på (slice 5). Admin-auth håndheves.
 */
export async function applyRecipeEdits(formData: FormData): Promise<void> {
  await assertAdminAction();

  const slug = String(formData.get("slug") ?? "");
  const recipeId = String(formData.get("recipeId") ?? "");
  const back = `/admin/recipes/${encodeURIComponent(slug)}/edit`;

  const recipe = (await publishedRecipes()).find((candidate) => candidate.id === recipeId);
  if (!recipe) redirect(`${back}?status=notfound`);

  // Hvilke ingredienslinjer brukes i et tilberedningssteg (for klassifiseringen av fjerning).
  const usedInStep = new Set<number>();
  for (const step of recipe.structuredSteps ?? []) {
    if (step.kind === "gather_ingredients" || step.kind === "gather_equipment") continue;
    for (const ref of step.ingredientRefs) usedInStep.add(ref.recipeIngredientPosition);
  }

  // Bygg per-linje-redigeringstilstand + de tilsvarende RecipeEditChange-ene for klassifisering.
  const edits = new Map<number, LineEditState>();
  const changes: RecipeEditChange[] = [];
  recipe.ingredients.forEach((line, position) => {
    if (formData.get(`remove_${position}`) === "on") {
      edits.set(position, { removed: true });
      changes.push({ type: "remove_ingredient", linePosition: position });
      return;
    }
    const rawQty = formData.get(`qty_${position}`);
    const rawUnit = formData.get(`unit_${position}`);
    if (rawQty === null || rawUnit === null) return;
    const displayQuantity = Number(String(rawQty).replace(",", "."));
    const displayUnit = String(rawUnit) as DisplayUnit;
    if (!Number.isFinite(displayQuantity) || displayQuantity <= 0) return;
    if (!DISPLAY_UNITS.has(displayUnit)) return;
    // Bare en faktisk endring teller (samme mengde+enhet ⇒ ingen endring).
    if (line.displayQuantity === displayQuantity && line.displayUnit === displayUnit) return;
    edits.set(position, { quantity: { displayQuantity, displayUnit } });
    changes.push({ type: "set_quantity", linePosition: position, displayQuantity, displayUnit });
  });

  if (changes.length === 0) redirect(`${back}?status=nochange`);

  // Deterministisk klassifisering (samme kjerne som UI-et viser). For slice 4a er mengde/enhet alltid
  // oppløsbar (g/ml/ts/ss/stk), så «agent» oppstår kun ved fjerning av en steg-brukt ingrediens.
  const ctx: RecipeEditContext = {
    isKnownIngredient: () => true,
    isUnitUsable: () => true,
    lineIngredientId: (pos) => recipe.ingredients[pos]?.ingredientId,
    isLineUsedInStep: (pos) => usedInStep.has(pos),
  };
  const classification = classifyRecipeEdit(changes, ctx);
  if (classification.mode === "agent") {
    // Agent-sporet kobles på i slice 5; inntil da holdes slike redigeringer tilbake (ikke lagret).
    redirect(`${back}?status=agent`);
  }

  const facts = new Map(
    recipe.ingredients.map((line) => [
      line.ingredientId,
      { gramPerPiece: gramPerPieceByIngredientId.get(line.ingredientId) },
    ]),
  );
  const ingredients = buildOverrideIngredients(recipe.ingredients, edits, facts);

  const repo = getRecipeOverrideRepository();
  if (!repo) redirect(`${back}?status=nostore`);
  try {
    await repo.upsert({ recipeId, ingredients });
  } catch {
    redirect(`${back}?status=error`);
  }
  revalidatePath(`/oppskrifter/${encodeURIComponent(slug)}`);
  revalidatePath(back);
  redirect(`${back}?status=ok`);
}
