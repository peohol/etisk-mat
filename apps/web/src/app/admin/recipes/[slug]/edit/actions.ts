"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  classifyRecipeEdit,
  type DisplayUnit,
  type RecipeEditChange,
  type RecipeEditContext,
  type RecipeIngredient,
} from "@etisk-mat/domain";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getRecipeOverrideRepository } from "@/lib/supabase/recipe-override";
import { publishedRecipes } from "@/lib/recipe-data";
import { applyRecipeOverride } from "@/data/recipe-override";
import { buildOverrideIngredients, isUnitUsableForLine, type LineEditState } from "@/data/recipe-edit-apply";
import { editFactsByIngredientId } from "@/data/recipe-edit-facts";

const DISPLAY_UNITS = new Set<DisplayUnit>(["g", "ml", "ts", "ss", "stk"]);

/**
 * Effektuerer admins mengde-/enhetsendringer + linjefjerninger på en publisert oppskrift (ADR 0132,
 * slice 4a). Klassifiserer deterministisk: kan alt utføres umiddelbart, skrives et `recipe_overrides`-
 * overlegg (visningen regner skår på nytt – admin overstyrer aldri skår). En endring agenten må se på
 * (fjerning av en steg-brukt ingrediens, eller en enhet uten omregningsdata) holdes tilbake til
 * agent-sporet kobles på (slice 5). Admin-auth håndheves.
 *
 * VIKTIG: redigeringen bygger oppå den GJELDENDE (ev. allerede overlagte) oppskriften, ikke den innbakte
 * bunten – så en ny lagring ikke overskriver tidligere lagrede endringer (Codex P2).
 */
export async function applyRecipeEdits(formData: FormData): Promise<void> {
  await assertAdminAction();

  const slug = String(formData.get("slug") ?? "");
  const recipeId = String(formData.get("recipeId") ?? "");
  const back = `/admin/recipes/${encodeURIComponent(slug)}/edit`;

  const bundled = (await publishedRecipes()).find((candidate) => candidate.id === recipeId);
  if (!bundled) redirect(`${back}?status=notfound`);

  // Bygg oppå den GJELDENDE oppskriften: et eksisterende overlegg er fasit (Codex P2).
  const repo = getRecipeOverrideRepository();
  const existing = repo ? await repo.findByRecipeId(recipeId).catch(() => null) : null;
  const recipe = existing ? applyRecipeOverride(bundled, existing) : bundled;

  // Hvilke ingredienslinjer brukes i et tilberedningssteg (for klassifiseringen av fjerning).
  const usedInStep = new Set<number>();
  for (const step of recipe.structuredSteps ?? []) {
    if (step.kind === "gather_ingredients" || step.kind === "gather_equipment") continue;
    for (const ref of step.ingredientRefs) usedInStep.add(ref.recipeIngredientPosition);
  }
  const lineByPosition = new Map<number, RecipeIngredient>(
    recipe.ingredients.map((line, position) => [position, line]),
  );

  // Per-linje-redigeringstilstand + de tilsvarende RecipeEditChange-ene for klassifisering.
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
    if (line.displayQuantity === displayQuantity && line.displayUnit === displayUnit) return;
    edits.set(position, { quantity: { displayQuantity, displayUnit } });
    changes.push({ type: "set_quantity", linePosition: position, displayQuantity, displayUnit });
  });

  if (changes.length === 0) redirect(`${back}?status=nochange`);

  // Deterministisk klassifisering (samme kjerne som UI-et viser). `agent` oppstår ved fjerning av en
  // steg-brukt ingrediens ELLER en enhet uten omregningsdata (volum uten tetthet osv., Codex P2).
  const ctx: RecipeEditContext = {
    isKnownIngredient: () => true,
    isUnitUsable: (ingredientId, unit) => {
      const line = recipe.ingredients.find((candidate) => candidate.ingredientId === ingredientId);
      if (!line) return false;
      return isUnitUsableForLine(unit, editFactsByIngredientId.get(ingredientId) ?? {}, line);
    },
    lineIngredientId: (pos) => lineByPosition.get(pos)?.ingredientId,
    isLineUsedInStep: (pos) => usedInStep.has(pos),
  };
  if (classifyRecipeEdit(changes, ctx).mode === "agent") {
    // Agent-sporet kobles på i slice 5; inntil da holdes slike redigeringer tilbake (ikke lagret).
    redirect(`${back}?status=agent`);
  }

  const ingredients = buildOverrideIngredients(recipe.ingredients, edits, editFactsByIngredientId);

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
