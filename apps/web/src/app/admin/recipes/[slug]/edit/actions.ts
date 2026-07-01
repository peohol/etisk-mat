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
import {
  buildOverrideIngredients,
  isUnitUsableForLine,
  isUnitUsableForNewLine,
  type AddedIngredientLine,
  type LineEditState,
} from "@/data/recipe-edit-apply";
import { editFactsByIngredientId } from "@/data/recipe-edit-facts";

const DISPLAY_UNITS = new Set<DisplayUnit>(["g", "ml", "ts", "ss", "stk"]);

/** Trygt parse av et JSON-hiddenfelt til en liste (aldri kast – ugyldig ⇒ tom liste). */
function parseJsonArray(raw: FormDataEntryValue | null): unknown[] {
  if (typeof raw !== "string" || raw.trim().length === 0) return [];
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

/** Leser admins tillegg av kjente ingredienser (slice 4b) fra det serialiserte skjemafeltet. */
function readAdditions(formData: FormData): AddedIngredientLine[] {
  const additions: AddedIngredientLine[] = [];
  for (const entry of parseJsonArray(formData.get("additions"))) {
    if (typeof entry !== "object" || entry === null) continue;
    const record = entry as Record<string, unknown>;
    const ingredientId = typeof record.ingredientId === "string" ? record.ingredientId : "";
    const displayQuantity = Number(record.displayQuantity);
    const displayUnit = String(record.displayUnit) as DisplayUnit;
    if (ingredientId.length === 0) continue;
    if (!Number.isFinite(displayQuantity) || displayQuantity <= 0) continue;
    if (!DISPLAY_UNITS.has(displayUnit)) continue;
    additions.push({
      ingredientId,
      displayQuantity,
      displayUnit,
      // `countedUnit` (delenhet) gir bare mening for `stk` (ADR 0099) – ellers ville RecipeIngredient-
      // valideringen kastet. UI-et setter det aldri for tillegg; dette er defensivt mot rå forespørsler.
      ...(displayUnit === "stk" &&
      typeof record.countedUnit === "string" &&
      record.countedUnit.length > 0
        ? { countedUnit: record.countedUnit }
        : {}),
      ...(typeof record.note === "string" && record.note.trim().length > 0
        ? { note: record.note.trim() }
        : {}),
    });
  }
  return additions;
}

/** Leser en serialisert liste med tekster (utstyr/steg), trimmet og uten tomme elementer. */
function readStrings(raw: FormDataEntryValue | null): string[] {
  return parseJsonArray(raw)
    .map((value) => (typeof value === "string" ? value.trim() : ""))
    .filter((value) => value.length > 0);
}

/**
 * Effektuerer admins redigering av en publisert oppskrift (ADR 0132, slice 4a + 4b). Klassifiserer
 * deterministisk: kan ALT utføres umiddelbart (mengde/enhet, fjern linje, legg til en KJENT ingrediens
 * med oppløselig enhet), skrives et `recipe_overrides`-overlegg og skår regnes på nytt – admin overstyrer
 * aldri skår. Krever minst én endring agenten må se på (fjerning av en steg-brukt ingrediens, en enhet uten
 * omregningsdata, en ny ingrediens uten data i korpuset, endret utstyr eller endret stegtekst), holdes HELE
 * settet tilbake til agent-sporet kobles på (slice 5). Admin-auth håndheves.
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

  // Per-linje-redigeringstilstand (mengde/fjern) + de tilsvarende RecipeEditChange-ene for klassifisering.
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

  // Tillegg (slice 4b): nye ingredienser + utstyr + omskrevet stegtekst.
  const additions = readAdditions(formData);
  for (const add of additions) {
    changes.push({
      type: "add_ingredient",
      ingredientId: add.ingredientId,
      displayQuantity: add.displayQuantity,
      displayUnit: add.displayUnit,
      ...(add.countedUnit !== undefined ? { countedUnit: add.countedUnit } : {}),
      ...(add.note !== undefined ? { note: add.note } : {}),
    });
  }
  for (const name of readStrings(formData.get("equipmentAdds"))) {
    changes.push({ type: "add_equipment", name });
  }
  for (const name of readStrings(formData.get("equipmentRemoves"))) {
    changes.push({ type: "remove_equipment", name });
  }
  const rewrittenSteps = readStrings(formData.get("steps"));
  if (rewrittenSteps.length > 0) {
    changes.push({ type: "edit_steps", steps: rewrittenSteps });
  }

  if (changes.length === 0) redirect(`${back}?status=nochange`);

  // Deterministisk klassifisering (samme kjerne som UI-et viser). `agent` oppstår ved fjerning av en
  // steg-brukt ingrediens, en enhet uten omregningsdata, en ukjent ny ingrediens, eller endret utstyr/steg.
  const ctx: RecipeEditContext = {
    isKnownIngredient: (ingredientId) => editFactsByIngredientId.has(ingredientId),
    isUnitUsable: (ingredientId, unit, countedUnit) => {
      const facts = editFactsByIngredientId.get(ingredientId) ?? {};
      const line = recipe.ingredients.find((candidate) => candidate.ingredientId === ingredientId);
      return line
        ? isUnitUsableForLine(unit, facts, line)
        : isUnitUsableForNewLine(unit, facts, countedUnit);
    },
    lineIngredientId: (pos) => lineByPosition.get(pos)?.ingredientId,
    isLineUsedInStep: (pos) => usedInStep.has(pos),
  };
  if (classifyRecipeEdit(changes, ctx).mode === "agent") {
    // Agent-sporet kobles på i slice 5; inntil da holdes slike redigeringer tilbake (ikke lagret).
    redirect(`${back}?status=agent`);
  }

  // Umiddelbart spor: kun mengde/enhet, fjerning og tillegg av kjente ingredienser når hit (utstyr/steg
  // er alltid agent). Bygg den redigerte ingredienslista og lagre overlegget.
  const ingredients = buildOverrideIngredients(
    recipe.ingredients,
    edits,
    editFactsByIngredientId,
    additions,
  );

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
