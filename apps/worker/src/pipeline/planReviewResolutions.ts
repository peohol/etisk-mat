import { z } from "zod";
import {
  CanonicalUnit,
  DisplayUnit,
  Recipe,
  RecipeIngredient,
  displayToCanonical,
  hasDeterministicConversion,
  type ReviewIssue,
  type ReviewIssueKind,
  type ReviewResolution,
  type ReviewResolutionAction,
} from "@etisk-mat/domain";

/**
 * Ren, deterministisk effektuering av admins review-beslutninger (ADR 0102/0103, Fase 3).
 *
 * «Filer som innboks, Supabase som fasit»: pipelinen skriver `ReviewIssue`-er som fil-artefakter, admin
 * skriver `ReviewResolution`-er til Supabase, og DETTE laget regner ut hva beslutningene gjør med
 * oppskriften – uten I/O. Et tynt apply-CLI leser filer + Supabase, kaller denne planleggeren, skriver
 * den korrigerte oppskriften tilbake, markerer issuene resolved/dismissed og kjører gaten på nytt.
 *
 * Idempotent og trygt: hver beslutning valideres mot domeneskjemaet før den anvendes; en ugyldig
 * beslutning hoppes over med en grunn (korrumperer aldri oppskriften), og en beslutning på et issue som
 * ikke er åpent ignoreres. Foreløpig effektueres de handlingene som lukker loopen for de formbaserte
 * issuene: `set_quantity` (recipe_line), `remove` (recipe_line → fjern ingredienslinjen, ELLER equipment
 * → fjern utstyret fra `recipe.equipment`, f.eks. unused_equipment), `dismiss` og `requeue`. Øvrige
 * handlinger rapporteres som «ikke effektuert ennå» til de respektive issue-typene kobles på.
 */

export interface ReviewResolutionOutcome {
  issueId: string;
  action: ReviewResolutionAction;
  /** Ble beslutningen anvendt? */
  applied: boolean;
  /** Hvorfor den ble hoppet over (kun når `applied` er false). */
  reason?: string;
}

export interface ReviewResolutionPlan {
  /** Oppskriften etter at beslutningene er anvendt (uendret referanse hvis ingen endring traff den). */
  recipe: Recipe;
  /** Issues som skal markeres `resolved`. */
  resolvedIssueIds: string[];
  /** Issues som skal markeres `dismissed`. */
  dismissedIssueIds: string[];
  /** Ba minst én beslutning om at kandidaten skal kjøres gjennom pipelinen på nytt? */
  requeue: boolean;
  /** Per-beslutning-utfall (rekkefølge som inn). */
  outcomes: ReviewResolutionOutcome[];
}

function numberFrom(payload: Record<string, unknown> | undefined, key: string): number | undefined {
  const value = payload?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** Bygger den korrigerte ingredienslinjen for `set_quantity` (eller en grunn til at den ikke går). */
function buildQuantityLine(
  existing: RecipeIngredient,
  payload: Record<string, unknown> | undefined,
  kind: ReviewIssueKind,
): { line: RecipeIngredient } | { reason: string } {
  const displayQuantity = numberFrom(payload, "displayQuantity");
  const unit = DisplayUnit.safeParse(payload?.["displayUnit"]);
  if (displayQuantity === undefined || displayQuantity <= 0 || !unit.success) {
    return { reason: "set_quantity krever gyldig displayQuantity (> 0) og displayUnit i structuredPayload." };
  }
  const displayUnit = unit.data;

  const next: Record<string, unknown> = { ...existing };
  delete next.unspecifiedQuantity;
  next.optional = false;
  next.displayQuantity = displayQuantity;
  next.displayUnit = displayUnit;
  if (displayUnit !== "stk") delete next.countedUnit; // countedUnit gir bare mening for stk (ADR 0006)

  if (hasDeterministicConversion(displayUnit)) {
    // g/ml/ts/ss: kanonisk mengde er deterministisk og PÅKREVD – regn den ut, ikke stol på input.
    const canonical = displayToCanonical(displayQuantity, displayUnit);
    next.canonicalQuantity = canonical.quantity;
    next.canonicalUnit = canonical.unit;
  } else {
    // stk: ingen deterministisk omregning – bruk eksplisitt kanonisk mengde fra admin hvis oppgitt.
    const canonicalQuantity = numberFrom(payload, "canonicalQuantity");
    const canonicalUnit = CanonicalUnit.safeParse(payload?.["canonicalUnit"]);
    if (canonicalQuantity !== undefined && canonicalQuantity > 0 && canonicalUnit.success) {
      next.canonicalQuantity = canonicalQuantity;
      next.canonicalUnit = canonicalUnit.data;
    } else {
      delete next.canonicalQuantity;
      delete next.canonicalUnit;
    }
  }

  // Notat: en eksplisitt `note` i payloaden vinner (tom/blank fjerner det). Ellers fjernes notatet når
  // problemet nettopp VAR mengde-i-notat (mengden er nå strukturert), og beholdes uendret for resten.
  if (payload && "note" in payload) {
    const note = payload.note;
    if (typeof note === "string" && note.trim().length > 0) next.note = note.trim();
    else delete next.note;
  } else if (kind === "quantity_in_note") {
    delete next.note;
  }

  const parsed = RecipeIngredient.safeParse(next);
  if (!parsed.success) {
    return { reason: `Den oppdaterte linjen er ugyldig: ${parsed.error.issues[0]?.message ?? "ukjent feil"}` };
  }
  return { line: parsed.data };
}

/** Liste av ikke-tomme, trimmede tekster fra payloaden (ikke-array eller ugyldig element ⇒ undefined). */
const NON_EMPTY_STRINGS = z.array(z.string().min(1));

function trimmedStringList(
  payload: Record<string, unknown> | undefined,
  key: string,
): string[] | { invalid: true } | undefined {
  const raw = payload?.[key];
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) return { invalid: true };
  const trimmed = raw.map((item) => (typeof item === "string" ? item.trim() : item));
  const parsed = NON_EMPTY_STRINGS.safeParse(trimmed.filter((item) => item !== ""));
  return parsed.success ? parsed.data : { invalid: true };
}

/**
 * Bygger de korrigerte steg-/utstyrsfeltene for `edit_steps` (eller en grunn til at den ikke går). Admin
 * oppgir en ny flat `steps`-liste (påkrevd, ≥ 1) og kan valgfritt oppgi en ny `equipment`-liste. De
 * fire-seksjons-feltene (`preparationSteps`/`cookingSteps`) og de strukturerte stegene NULLSTILLES: den
 * flate lista er nå autoritativ, og pipelinen re-genererer den rike strukturen ved neste kjøring
 * (`requeue`). Ren funksjon – ingen klokke/I/O.
 */
function buildEditedSteps(
  payload: Record<string, unknown> | undefined,
): { steps: string[]; equipment?: string[] } | { reason: string } {
  const steps = trimmedStringList(payload, "steps");
  if (steps === undefined || "invalid" in steps || steps.length === 0) {
    return { reason: "edit_steps krever en ikke-tom steps-liste (string[]) i structuredPayload." };
  }
  const equipment = trimmedStringList(payload, "equipment");
  if (equipment !== undefined && "invalid" in equipment) {
    return { reason: "edit_steps: equipment må være en liste av ikke-tomme tekster." };
  }
  return { steps, ...(equipment !== undefined ? { equipment } : {}) };
}

/** Effektuerer review-beslutninger på en oppskrift. Ren funksjon; `now` brukes som ny `updatedAt`. */
export function planReviewResolutions(
  recipe: Recipe,
  issues: readonly ReviewIssue[],
  resolutions: readonly ReviewResolution[],
  now: string,
): ReviewResolutionPlan {
  const issueById = new Map(issues.map((issue) => [issue.id, issue]));
  const nextIngredients = [...recipe.ingredients];
  let nextEquipment = [...recipe.equipment];
  let equipmentChanged = false;
  let nextSteps = recipe.steps;
  let stepsEdited = false;
  const removeIndices = new Set<number>();
  const removedIssueIds = new Set<string>();
  const outcomes: ReviewResolutionOutcome[] = [];
  const resolvedIssueIds: string[] = [];
  const dismissedIssueIds: string[] = [];
  let requeue = false;
  let recipeChanged = false;

  const skip = (issueId: string, action: ReviewResolutionAction, reason: string) => {
    outcomes.push({ issueId, action, applied: false, reason });
  };
  const requireLine = (issue: ReviewIssue): number | undefined =>
    issue.subjectType === "recipe_line" && issue.linePosition !== undefined
      ? issue.linePosition
      : undefined;

  for (const resolution of resolutions) {
    const { issueId, action } = resolution;
    const issue = issueById.get(issueId);
    if (issue === undefined) {
      skip(issueId, action, "Fant ikke issuet beslutningen gjelder.");
      continue;
    }
    if (issue.status !== "open") {
      skip(issueId, action, `Issuet er allerede ${issue.status}.`);
      continue;
    }

    switch (action) {
      case "dismiss": {
        dismissedIssueIds.push(issueId);
        outcomes.push({ issueId, action, applied: true });
        break;
      }
      case "requeue": {
        requeue = true;
        resolvedIssueIds.push(issueId);
        outcomes.push({ issueId, action, applied: true });
        break;
      }
      case "set_quantity": {
        const linePosition = requireLine(issue);
        const existing = linePosition !== undefined ? nextIngredients[linePosition] : undefined;
        if (linePosition === undefined || existing === undefined) {
          skip(issueId, action, "set_quantity krever et åpent recipe_line-issue med gyldig linje.");
          break;
        }
        const built = buildQuantityLine(existing, resolution.structuredPayload, issue.kind);
        if ("reason" in built) {
          skip(issueId, action, built.reason);
          break;
        }
        nextIngredients[linePosition] = built.line;
        recipeChanged = true;
        resolvedIssueIds.push(issueId);
        outcomes.push({ issueId, action, applied: true });
        break;
      }
      case "remove": {
        // Utstyr (unused_equipment): «fjern» = ta navnet ut av utstyrslista. Stegene MÅ da
        // også invalideres: `structuredSteps` bærer eget `equipment` per steg + et
        // gather_equipment-steg, som RecipeDetail/CookingMode viser – ellers kunne det fjernede
        // utstyret fortsatt dukke opp i steg-metadataen (Codex P2). De re-genereres autoritativt
        // ved neste pipeline-kjøring; visning/matlaging faller i mellomtiden tilbake til de
        // deterministisk utledede stegene (bygd fra den oppdaterte `recipe.equipment`).
        if (issue.subjectType === "equipment") {
          const name = issue.equipmentName;
          if (name === undefined || !nextEquipment.includes(name)) {
            skip(issueId, action, "remove krever et åpent equipment-issue med et utstyr som finnes i lista.");
            break;
          }
          nextEquipment = nextEquipment.filter((item) => item !== name);
          equipmentChanged = true;
          resolvedIssueIds.push(issueId);
          outcomes.push({ issueId, action, applied: true });
          break;
        }
        const linePosition = requireLine(issue);
        if (linePosition === undefined || linePosition >= nextIngredients.length) {
          skip(issueId, action, "remove krever et åpent recipe_line- eller equipment-issue med gyldig mål.");
          break;
        }
        removeIndices.add(linePosition);
        removedIssueIds.add(issueId);
        resolvedIssueIds.push(issueId);
        outcomes.push({ issueId, action, applied: true });
        break;
      }
      case "edit_steps": {
        // Steg-/utstyrsretting (feilplassert steg, ubrukt utstyr): admin oppgir en korrigert flat
        // steg-liste (og valgfritt en ny utstyrsliste). De strukturerte stegene + fire-seksjons-
        // feltene nullstilles og re-genereres autoritativt ved neste pipeline-kjøring.
        const built = buildEditedSteps(resolution.structuredPayload);
        if ("reason" in built) {
          skip(issueId, action, built.reason);
          break;
        }
        nextSteps = built.steps;
        stepsEdited = true;
        recipeChanged = true;
        if (built.equipment !== undefined) {
          nextEquipment = built.equipment;
          equipmentChanged = true;
        }
        resolvedIssueIds.push(issueId);
        outcomes.push({ issueId, action, applied: true });
        break;
      }
      default: {
        skip(
          issueId,
          action,
          `Handlingen '${action}' er ikke effektuert ennå (kobles på med sin issue-type).`,
        );
        break;
      }
    }
  }

  let finalIngredients = nextIngredients;
  // Fjerning forskyver ingredienslinjenes POSISJONER, som `structuredSteps[].ingredientRefs` peker på
  // (ADR 0104). Da blir de strukturerte stegene stale; vi dropper dem heller enn å re-mappe (visning/
  // matlaging faller tilbake til deterministisk utledede steg, og pipelinen re-genererer dem
  // autoritativt ved neste kjøring).
  let stepsInvalidated = false;
  if (removeIndices.size > 0) {
    const remaining = nextIngredients.filter((_, index) => !removeIndices.has(index));
    if (remaining.length < 1) {
      // Kan ikke tømme oppskriften – angre alle fjern-beslutningene.
      for (const outcome of outcomes) {
        if (outcome.action === "remove" && outcome.applied) {
          outcome.applied = false;
          outcome.reason = "Kan ikke fjerne alle ingrediensene fra oppskriften.";
        }
      }
      const index = (id: string) => resolvedIssueIds.indexOf(id);
      for (const id of removedIssueIds) {
        const at = index(id);
        if (at !== -1) resolvedIssueIds.splice(at, 1);
      }
    } else {
      finalIngredients = remaining;
      recipeChanged = true;
      stepsInvalidated = true;
    }
  }

  // Linjefjerning (forskjøvne posisjoner), utstyrsfjerning (stale steg-utstyr) OG steg-retting
  // (`edit_steps`) gjør de strukturerte stegene utdaterte – drop dem heller enn å re-mappe.
  const dropStructuredSteps = stepsInvalidated || equipmentChanged || stepsEdited;
  const updatedRecipe =
    recipeChanged || equipmentChanged
      ? Recipe.parse({
          ...recipe,
          ingredients: finalIngredients,
          ...(equipmentChanged ? { equipment: nextEquipment } : {}),
          // edit_steps: den flate lista blir autoritativ; fire-seksjons-feltene nullstilles og
          // re-genereres ved neste kjøring (ellers kunne en stale fase-split vises over nye steg).
          ...(stepsEdited ? { steps: nextSteps, preparationSteps: [], cookingSteps: [] } : {}),
          ...(dropStructuredSteps ? { structuredSteps: undefined } : {}),
          updatedAt: now,
        })
      : recipe;

  return {
    recipe: updatedRecipe,
    resolvedIssueIds: [...new Set(resolvedIssueIds)],
    dismissedIssueIds: [...new Set(dismissedIssueIds)],
    requeue,
    outcomes,
  };
}
