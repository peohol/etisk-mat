"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  buildRecipeOverrideAuditEntry,
  buildRecipeSubmission,
  classifyRecipeEdit,
  planOverrideUndo,
  type DisplayUnit,
  type Recipe,
  type RecipeEditChange,
  type RecipeEditContext,
  type RecipeIngredient,
} from "@etisk-mat/domain";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getRecipeOverrideRepository } from "@/lib/supabase/recipe-override";
import {
  getRecipeOverrideAuditRepository,
  loadOverrideAuditForRecipe,
} from "@/lib/supabase/recipe-override-audit";
import { getRecipeSubmissionRepository } from "@/lib/supabase/recipe-submission";
import { publishedRecipes } from "@/lib/recipe-data";
import { applyRecipeOverride } from "@/data/recipe-override";
import {
  buildOverrideIngredients,
  isUnitUsableForLine,
  isUnitUsableForNewLine,
  type AddedIngredientLine,
  type LineEditState,
} from "@/data/recipe-edit-apply";
import { editFactsByIngredientId, nameByIngredientId } from "@/data/recipe-edit-facts";
import {
  buildRecipeEditSubmissionText,
  hasAgentTrackEdits,
  renderNewIngredientLine,
  type AgentTrackEdits,
  type NewIngredientRequest,
} from "@/data/recipe-edit-submission";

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

/** Leser admins tillegg av KJENTE ingredienser (slice 4b) fra det serialiserte skjemafeltet. */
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

/** Leser admins fritekst-tillegg av NYE (ikke-korpus) ingredienser (slice 5) – alltid agent-sporet. */
function readNewIngredients(formData: FormData): NewIngredientRequest[] {
  const requests: NewIngredientRequest[] = [];
  for (const entry of parseJsonArray(formData.get("newIngredients"))) {
    if (typeof entry !== "object" || entry === null) continue;
    const record = entry as Record<string, unknown>;
    const name = typeof record.name === "string" ? record.name.trim() : "";
    if (name.length === 0) continue;
    const displayQuantity = Number(record.displayQuantity);
    const displayUnit = String(record.displayUnit) as DisplayUnit;
    requests.push({
      name,
      ...(Number.isFinite(displayQuantity) && displayQuantity > 0 ? { displayQuantity } : {}),
      ...(DISPLAY_UNITS.has(displayUnit) ? { displayUnit } : {}),
      ...(typeof record.note === "string" && record.note.trim().length > 0
        ? { note: record.note.trim() }
        : {}),
    });
  }
  return requests;
}

/** Leser en serialisert liste med tekster (utstyr/steg), trimmet og uten tomme elementer. */
function readStrings(raw: FormDataEntryValue | null): string[] {
  return parseJsonArray(raw)
    .map((value) => (typeof value === "string" ? value.trim() : ""))
    .filter((value) => value.length > 0);
}

/** Gjengir en ingredienslinje som en menneskelesbar tekstlinje (for agent-innsendingen). */
function renderIngredientLine(line: RecipeIngredient): string {
  const name = nameByIngredientId.get(line.ingredientId) ?? line.ingredientId;
  if (line.unspecifiedQuantity) return `${name} (${line.note ?? "etter smak"})`;
  const unit = line.countedUnit ?? line.displayUnit ?? "";
  const amount = `${line.displayQuantity ?? ""} ${unit}`.trim();
  const note = line.note ? `, ${line.note}` : "";
  return `${amount} ${name}${note}`.trim();
}

/** Best-effort innlogget admin-e-post (for provenans), eller `undefined`. Kaster aldri. */
async function adminActor(): Promise<string | undefined> {
  return getAuthenticatedUser()
    .then((user) => user?.email ?? undefined)
    .catch(() => undefined);
}

/**
 * Best-effort audit-logg for en overlegg-hendelse (ADR 0132 slice 6). Feiler ALDRI redigeringen –
 * `recipe_overrides` er fasit; audit-loggen er sporet ved siden av.
 */
async function appendOverrideAudit(
  recipeId: string,
  ingredients: RecipeIngredient[],
  previousIngredients: RecipeIngredient[] | undefined,
  event: "applied" | "undone",
  updatedBy: string | undefined,
): Promise<void> {
  const auditRepo = getRecipeOverrideAuditRepository();
  if (!auditRepo) return;
  try {
    const entry = buildRecipeOverrideAuditEntry(
      {
        recipeId,
        ingredients,
        ...(previousIngredients ? { previousIngredients } : {}),
        ...(updatedBy ? { updatedBy } : {}),
      },
      event,
      { id: randomUUID(), now: new Date().toISOString() },
    );
    await auditRepo.append(entry);
  } catch {
    // Bevisst svelget: audit er sekundært til fasit-skrivingen.
  }
}

/** Den ØNSKEDE (ferdig redigerte) oppskriften + kontekst-notater som sendes til pipelinen. */
interface DesiredRecipe {
  ingredients: string[];
  equipment: string[];
  steps: string[];
  notes: string[];
}

/** Sender en agent-spors redigering til pipeline-innboksen (`recipe_submissions`). Returnerer status. */
async function submitAgentEdit(
  recipe: Recipe,
  slug: string,
  desired: DesiredRecipe,
): Promise<"queued" | "nostore" | "error"> {
  const repo = getRecipeSubmissionRepository();
  if (!repo) return "nostore";

  const rawText = buildRecipeEditSubmissionText({
    title: recipe.title,
    slug,
    sourceLabel: recipe.source.publisher ?? recipe.source.title,
    ingredients: desired.ingredients,
    equipment: desired.equipment,
    steps: desired.steps,
    notes: desired.notes,
  });

  const submittedBy = await getAuthenticatedUser()
    .then((user) => user?.email ?? undefined)
    .catch(() => undefined);

  try {
    const submission = buildRecipeSubmission(
      {
        rawText,
        sourceTitle: recipe.title,
        note: `Admin-redigering av publisert oppskrift (${slug}).`,
        ...(submittedBy ? { submittedBy } : {}),
      },
      { id: randomUUID(), now: new Date().toISOString() },
    );
    await repo.create(submission);
    return "queued";
  } catch {
    return "error";
  }
}

/**
 * Effektuerer admins redigering av en publisert oppskrift (ADR 0132, slice 4a/4b/5). Klassifiserer
 * deterministisk:
 *  - ⚡ UMIDDELBART (mengde/enhet, fjern linje, legg til en KJENT ingrediens med oppløselig enhet): et
 *    `recipe_overrides`-overlegg skrives og skår regnes på nytt – admin overstyrer aldri skår.
 *  - 🤖 AGENT (ny fritekst-ingrediens som må hentes inn, endret utstyr/stegtekst, fjerning av en steg-brukt
 *    ingrediens): hele redigeringen sendes som en re-køet kandidat til pipeline-innboksen
 *    (`recipe_submissions`, ADR 0110/0116) med redigeringskontekst. Ingenting lagres som overlegg da.
 * Admin-auth håndheves.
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
  const removedStepIngredients: string[] = [];
  recipe.ingredients.forEach((line, position) => {
    if (formData.get(`remove_${position}`) === "on") {
      edits.set(position, { removed: true });
      changes.push({ type: "remove_ingredient", linePosition: position });
      if (usedInStep.has(position)) removedStepIngredients.push(renderIngredientLine(line));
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

  // Tillegg (slice 4b/5): kjente korpus-ingredienser, nye fritekst-ingredienser, utstyr og steg.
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
  const newIngredients = readNewIngredients(formData);
  for (const request of newIngredients) {
    changes.push({
      type: "add_new_ingredient",
      name: request.name,
      ...(request.displayQuantity !== undefined ? { displayQuantity: request.displayQuantity } : {}),
      ...(request.displayUnit !== undefined ? { displayUnit: request.displayUnit } : {}),
      ...(request.note !== undefined ? { note: request.note } : {}),
    });
  }
  const addedEquipment = readStrings(formData.get("equipmentAdds"));
  const removedEquipment = readStrings(formData.get("equipmentRemoves"));
  for (const name of addedEquipment) changes.push({ type: "add_equipment", name });
  for (const name of removedEquipment) changes.push({ type: "remove_equipment", name });
  const rewrittenSteps = readStrings(formData.get("steps"));
  if (rewrittenSteps.length > 0) changes.push({ type: "edit_steps", steps: rewrittenSteps });

  if (changes.length === 0) redirect(`${back}?status=nochange`);

  // Den redigerte ingredienslista fra de UMIDDELBARE endringene (mengde/enhet, fjerning, kjent tillegg).
  // Brukes både av det umiddelbare sporet (overlegg) OG som grunnlag i agent-sporet, så umiddelbare
  // endringer aldri går tapt i en blandet innsending (Codex P1 på #428).
  const editedIngredients = buildOverrideIngredients(
    recipe.ingredients,
    edits,
    editFactsByIngredientId,
    additions,
  );

  // Deterministisk klassifisering (samme kjerne som UI-et viser).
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
    // Agent-sporet: send HELE den ønskede oppskriften til pipeline-innboksen (slice 5). De umiddelbare
    // endringene er allerede anvendt i `editedIngredients`; nye fritekst-ingredienser legges til, og
    // utstyr/steg justeres – slik at ingenting går tapt i en blandet innsending (Codex P1).
    const agentEdits: AgentTrackEdits = {
      newIngredients,
      addedEquipment,
      removedEquipment,
      removedStepIngredients,
      ...(rewrittenSteps.length > 0 ? { rewrittenSteps } : {}),
    };
    // Uten en representerbar agent-endring (kun en uoppløselig enhet, ikke mulig via UI-et) holdes den
    // tilbake i stedet for å sende en tom innsending.
    if (!hasAgentTrackEdits(agentEdits)) redirect(`${back}?status=agent`);

    const notes: string[] = [];
    for (const request of newIngredients) {
      notes.push(
        `«${request.name}» er ny og finnes ikke i databasen ennå – hentes inn kildebelagt før den kan telle i skåring.`,
      );
    }
    for (const name of removedStepIngredients) {
      notes.push(`«${name}» er fjernet, men var brukt i et steg – rydd fremgangsmåten deretter.`);
    }

    const desired: DesiredRecipe = {
      ingredients: [
        ...editedIngredients.map(renderIngredientLine),
        ...newIngredients.map(renderNewIngredientLine),
      ],
      equipment: [
        ...recipe.equipment.filter((name) => !removedEquipment.includes(name)),
        ...addedEquipment,
      ],
      steps: rewrittenSteps.length > 0 ? rewrittenSteps : recipe.steps,
      notes,
    };
    const outcome = await submitAgentEdit(recipe, slug, desired);
    revalidatePath(back);
    redirect(`${back}?status=${outcome}`);
  }

  // Umiddelbart spor: lagre overlegget med den redigerte ingredienslista.
  if (!repo) redirect(`${back}?status=nostore`);
  try {
    await repo.upsert({ recipeId, ingredients: editedIngredients });
  } catch {
    redirect(`${back}?status=error`);
  }
  // Sporbar audit-logg (ADR 0132 slice 6): forrige liste = et eksisterende overlegg (utelatt ⇒ bunt).
  await appendOverrideAudit(
    recipeId,
    editedIngredients,
    existing?.ingredients,
    "applied",
    await adminActor(),
  );
  revalidatePath(`/oppskrifter/${encodeURIComponent(slug)}`);
  revalidatePath(back);
  redirect(`${back}?status=ok`);
}

/**
 * Angrer den siste umiddelbare redigeringen av en publisert oppskrift (ADR 0132 slice 6). Leser audit-
 * historikken; er den nyeste hendelsen en `applied`-redigering, gjenopprettes overlegget til den forrige
 * lista (eller slettes helt om redigeringen var den første – tilbake til bunt-versjonen). Skriver en
 * sporbar `undone`-audit-rad. Admin-auth håndheves. Påvirker KUN det umiddelbare sporet (overlegg);
 * agent-innsendinger angres ikke her.
 */
export async function undoRecipeOverride(formData: FormData): Promise<void> {
  await assertAdminAction();

  const slug = String(formData.get("slug") ?? "");
  const recipeId = String(formData.get("recipeId") ?? "");
  const back = `/admin/recipes/${encodeURIComponent(slug)}/edit`;

  const repo = getRecipeOverrideRepository();
  if (!repo) redirect(`${back}?status=nostore`);

  // Les det GJELDENDE overlegget: angre krever at nyeste audit-snapshot fortsatt matcher det (Codex P2).
  const current = await repo.findByRecipeId(recipeId).catch(() => null);
  const plan = planOverrideUndo(
    await loadOverrideAuditForRecipe(recipeId),
    current?.ingredients ?? null,
  );
  if (!plan) redirect(`${back}?status=noundo`);

  try {
    if (plan.restoreTo === null) {
      await repo.delete(recipeId);
    } else {
      await repo.upsert({ recipeId, ingredients: plan.restoreTo });
    }
  } catch {
    redirect(`${back}?status=error`);
  }
  // Sporbar `undone`-rad: snapshot av lista som ble angret + hva vi gjenopprettet til.
  await appendOverrideAudit(
    recipeId,
    plan.undone.ingredients,
    plan.restoreTo ?? undefined,
    "undone",
    await adminActor(),
  );
  revalidatePath(`/oppskrifter/${encodeURIComponent(slug)}`);
  revalidatePath(back);
  redirect(`${back}?status=undone`);
}
