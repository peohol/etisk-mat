"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import {
  assembleEditedSteps,
  buildIngredientSubstitution,
  buildRecipeOverrideAuditEntry,
  buildRecipeSubmission,
  coerceKindForPhase,
  isGatherStep,
  PHASE_DEFAULT_KIND,
  planOverrideUndo,
  quantityText,
  RecipePresentationOverride,
  type DisplayUnit,
  type Recipe,
  type RecipeIngredient,
  type RecipeOverride,
  type RecipeStep,
  type RecipeVisibilityState,
  type StepKind,
} from "@etisk-mat/domain";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getRecipeOverrideRepository } from "@/lib/supabase/recipe-override";
import {
  getRecipeOverrideAuditRepository,
  loadOverrideAuditForRecipe,
} from "@/lib/supabase/recipe-override-audit";
import { getRecipeSubmissionRepository } from "@/lib/supabase/recipe-submission";
import { getRecipeAdminStateRepository } from "@/lib/supabase/recipe-admin-state";
import {
  getIngredientSubstitutionRepository,
  loadSubstitutionsForRecipe,
} from "@/lib/supabase/ingredient-substitution";
import { publishedRecipes } from "@/lib/recipe-data";
import { loadCandidateRecipe } from "@/data/recipe-review";
import { loadReviewIssuesForCandidate } from "@/data/review-issue";
import { loadReviewResolutions } from "@/lib/supabase/review-resolution";
import {
  candidateRecipeAsItWillBe,
  recipeEditFingerprint,
  STALE_RECIPE_EDIT_MESSAGE,
} from "@/data/recipe-edit-baseline";
import { resolveGuidedSteps } from "@/lib/guided-steps";
import {
  buildAddedIngredientLine,
  buildEditedIngredientLine,
  isUnitUsableForLine,
  isUnitUsableForNewLine,
} from "@/data/recipe-edit-apply";
import { editFactsByIngredientId, nameByIngredientId } from "@/data/recipe-edit-facts";
import {
  buildRecipeEditSubmissionText,
  renderNewIngredientLine,
  type NewIngredientRequest,
} from "@/data/recipe-edit-submission";

/*
 * Server actions for admin-redigering DIREKTE på oppskriftssiden (ADR 0152).
 *
 * Alt som kan avgjøres deterministisk lagres umiddelbart som et `recipe_overrides`-overlegg
 * (ingrediensliste + presentasjon: steg/utstyr/detaljer) med sporbar audit – skår/næring/pris regnes
 * alltid på nytt fra overlegget per forespørsel (admin overstyrer aldri skår). Én ting krever fortsatt
 * agentene: en NY ingrediens som ikke finnes i databasen (den må hentes inn kildebelagt). Da sendes
 * hele den ønskede oppskriften til pipeline-innboksen og oppskriften SKJULES midlertidig fra appen,
 * slik at den ikke vises med innhold vi ennå ikke har data for.
 */

const DISPLAY_UNITS: ReadonlySet<DisplayUnit> = new Set(["g", "ml", "ts", "ss", "stk"]);

export type AdminEditResult =
  | { ok: true; outcome: "saved"; warning?: string }
  | { ok: true; outcome: "queued"; hidden: boolean }
  | { ok: false; error: string };

export type AdminActionResult = { ok: true } | { ok: false; error: string };

/** En eksisterende linje slik editoren sender den tilbake (uendret/endret), eller en fjernet linje. */
export interface EditedLinePayload {
  /** Linjens posisjon i den GJELDENDE oppskriften (som editoren fikk den). */
  position: number;
  removed?: boolean;
  /** Ny mengde/enhet (utelatt = uendret). Kun enheter editoren fikk som gyldige. */
  displayQuantity?: number;
  displayUnit?: DisplayUnit;
  /** Nytt notat: streng (kan være tom = fjern notatet). Utelatt = uendret. */
  note?: string;
}

/** En NY linje med en kjent korpus-ingrediens (umiddelbart spor). */
export interface AddedLinePayload {
  ingredientId: string;
  displayQuantity: number;
  displayUnit: DisplayUnit;
  note?: string;
}

/** Ett redigert steg fra editoren. Kompliserte felter (refs/beholdere) beholdes server-side per id. */
export interface EditedStepPayload {
  /** Eksisterende steg-id (bevarer refs/beholdere/avhengigheter) eller en ny `step-admin-…`-id. */
  id: string;
  /** Fasen steget ligger i etter redigeringen (Forberedelser/Tilbereding/Servering). */
  phase: string;
  text: string;
  equipment: string[];
  /** Timer i sekunder + etikett; `null` = fjern timeren; utelatt = behold eksisterende. */
  timer?: { durationSeconds: number; label: string } | null;
}

export interface RecipeAdminEditPayload {
  recipeId: string;
  slug: string;
  /**
   * Fingeravtrykket av utgangspunktet editoren ble bygget fra (`RecipeAdminData.baseFingerprint`).
   * Lagringen avvises hvis oppskriften er endret siden (issue #601), så linjeposisjonene aldri
   * treffer feil linje og nyere arbeid aldri overskrives stille.
   */
  baseFingerprint: string;
  /**
   * Satt når det som redigeres er en pipeline-KANDIDAT (ADR 0160): basisoppskriften leses da fra
   * fil-køen (ikke `publishedRecipes()`), og overlegget lagres på samme `recipe_overrides`-mekanisme –
   * det anvendes ved visning både på vurderingssiden nå og på oppskriftssiden etter publisering.
   */
  candidateId?: string;
  /** Alle eksisterende linjer (i original rekkefølge) med ev. endringer/fjerning. */
  lines: EditedLinePayload[];
  /** Nye linjer med KJENTE ingredienser (legges til på slutten). */
  additions: AddedLinePayload[];
  /** Nye ingredienser som IKKE finnes i databasen (agent-sporet + midlertidig skjuling). */
  newIngredients: NewIngredientRequest[];
  /** Redigerte instruksjonssteg i endelig rekkefølge (per fase). Utelatt = stegene er urørt. */
  steps?: EditedStepPayload[];
  /** Redigert utstyrsliste. Utelatt = urørt. */
  equipment?: string[];
  /** Redigerte detaljer. Utelatt = urørt. */
  details?: {
    title?: string;
    description?: string;
    servings?: number;
    totalTimeMinutes?: number | null;
  };
}

/** Best-effort innlogget admin-e-post (for provenans), eller `undefined`. Kaster aldri. */
async function adminActor(): Promise<string | undefined> {
  return getAuthenticatedUser()
    .then((user) => user?.email ?? undefined)
    .catch(() => undefined);
}

/** Den gjeldende (ev. allerede overlagte) oppskriften + råoverlegget. */
async function currentRecipeState(recipeId: string): Promise<{
  recipe: Recipe;
  existing: RecipeOverride | null;
} | null> {
  // `publishedRecipes()` anvender aktive overlegg (ADR 0152), så dette ER den gjeldende oppskriften.
  const recipe = (await publishedRecipes()).find((candidate) => candidate.id === recipeId);
  if (!recipe) return null;
  const repo = getRecipeOverrideRepository();
  const existing = repo ? await repo.findByRecipeId(recipeId).catch(() => null) : null;
  return { recipe, existing };
}

/**
 * Samme gjeldende tilstand for en pipeline-KANDIDAT (ADR 0160): nøyaktig oppskriften vurderingssiden
 * viser og bygger editoren fra – fil-oppskriften med lagrede problemløsninger planlagt inn og
 * overlegget sist (`candidateRecipeAsItWillBe`, issue #601). `null` når kandidaten/oppskriften mangler
 * eller id-ene ikke stemmer overens.
 */
async function currentCandidateRecipeState(
  candidateId: string,
  recipeId: string,
): Promise<{ recipe: Recipe; existing: RecipeOverride | null } | null> {
  const fileRecipe = loadCandidateRecipe(candidateId);
  if (!fileRecipe || fileRecipe.id !== recipeId) return null;
  const repo = getRecipeOverrideRepository();
  const existing = repo ? await repo.findByRecipeId(recipeId).catch(() => null) : null;
  const issues = loadReviewIssuesForCandidate(candidateId);
  const resolutions = issues.length > 0 ? await loadReviewResolutions() : [];
  const { recipe } = candidateRecipeAsItWillBe({
    fileRecipe,
    issues,
    resolutions,
    override: existing,
    now: new Date().toISOString(),
  });
  return { recipe, existing };
}

/** Best-effort audit-logg for en overlegg-hendelse. Feiler ALDRI redigeringen. */
async function appendOverrideAudit(
  event: "applied" | "undone",
  next: {
    recipeId: string;
    ingredients: RecipeIngredient[];
    presentation?: RecipePresentationOverride;
  },
  previous: { ingredients: RecipeIngredient[]; presentation?: RecipePresentationOverride } | null,
): Promise<void> {
  const auditRepo = getRecipeOverrideAuditRepository();
  if (!auditRepo) return;
  try {
    const entry = buildRecipeOverrideAuditEntry(
      {
        recipeId: next.recipeId,
        ingredients: next.ingredients,
        ...(next.presentation ? { presentation: next.presentation } : {}),
        ...(previous ? { previousIngredients: previous.ingredients } : {}),
        ...(previous?.presentation ? { previousPresentation: previous.presentation } : {}),
        ...(await adminActor().then((actor) => (actor ? { updatedBy: actor } : {}))),
      },
      event,
      { id: randomUUID(), now: new Date().toISOString() },
    );
    await auditRepo.append(entry);
  } catch {
    // Bevisst svelget: audit er sekundært til fasit-skrivingen.
  }
}

/** Revalider alle flater som viser oppskriften. */
function revalidateRecipe(slug: string): void {
  revalidatePath(`/oppskrifter/${encodeURIComponent(slug)}`);
  revalidatePath(`/oppskrifter/${encodeURIComponent(slug)}/cook`);
  revalidatePath("/oppskrifter");
  revalidatePath("/");
}

/** Gjengir en ingredienslinje som menneskelesbar tekst (for agent-innsendingen). */
function renderIngredientLine(line: RecipeIngredient): string {
  const name = nameByIngredientId.get(line.ingredientId) ?? line.ingredientId;
  if (line.unspecifiedQuantity) return `${name} (${line.note ?? "etter smak"})`;
  const unit = line.countedUnit ?? line.displayUnit ?? "";
  const quantity =
    line.displayQuantity === undefined
      ? ""
      : quantityText(line.displayQuantity, line.displayQuantityMin);
  const amount = `${quantity} ${unit}`.trim();
  const note = line.note ? `, ${line.note}` : "";
  return `${amount} ${name}${note}`.trim();
}

/**
 * Bygger den nye ingredienslista + posisjonskartet (gammel → ny posisjon; fjernede mangler) fra
 * editorens linje-payload. Kaster ved ugyldige mengder/enheter (defensivt – UI-et gater allerede).
 *
 * REKKEFØLGE: editoren sender linjene i ØNSKET visningsrekkefølge (admin kan dra dem om), så vi
 * itererer `lines` i den rekkefølgen – ikke `current`. Linjenes `position` er fortsatt posisjonen i
 * den GJELDENDE oppskriften og brukes til oppslag mot `current` og til posisjonskartet, slik at
 * steg-refs og byttealternativer remappes riktig når rekkefølgen endres.
 */
function buildEditedIngredients(
  current: readonly RecipeIngredient[],
  lines: readonly EditedLinePayload[],
  additions: readonly AddedLinePayload[],
): { ingredients: RecipeIngredient[]; positionMap: Map<number, number> } {
  const ingredients: RecipeIngredient[] = [];
  const positionMap = new Map<number, number>();
  const seen = new Set<number>();

  for (const edit of lines) {
    const position = edit.position;
    const original = current[position];
    // Ukjent/duplisert posisjon: hopp over defensivt (UI-et sender hver eksisterende linje én gang).
    if (!original || seen.has(position)) continue;
    seen.add(position);
    if (edit.removed) continue;

    let line = original;
    const wantsQuantityChange =
      edit.displayQuantity !== undefined &&
      edit.displayUnit !== undefined &&
      (edit.displayQuantity !== original.displayQuantity ||
        edit.displayUnit !== original.displayUnit);
    const noteChanged =
      edit.note !== undefined && (edit.note.trim() || undefined) !== original.note;

    if (wantsQuantityChange) {
      const { displayQuantity, displayUnit } = edit;
      if (
        displayQuantity === undefined ||
        displayUnit === undefined ||
        !Number.isFinite(displayQuantity) ||
        displayQuantity <= 0 ||
        !DISPLAY_UNITS.has(displayUnit)
      ) {
        throw new Error(`Ugyldig mengde for linje ${position + 1}.`);
      }
      const facts = editFactsByIngredientId.get(original.ingredientId) ?? {};
      if (!isUnitUsableForLine(displayUnit, facts, original)) {
        throw new Error(
          `Enheten «${displayUnit}» kan ikke brukes for denne ingrediensen (mangler omregningsdata).`,
        );
      }
      const note = edit.note !== undefined ? edit.note.trim() : original.note;
      line = buildEditedIngredientLine(
        original,
        { displayQuantity, displayUnit, ...(note ? { note } : {}) },
        facts,
      );
    } else if (noteChanged) {
      const note = edit.note?.trim();
      const { note: _dropped, ...withoutNote } = line;
      line = { ...withoutNote, ...(note ? { note } : {}) } as RecipeIngredient;
    }

    positionMap.set(position, ingredients.length);
    ingredients.push(line);
  }

  // Sikkerhetsnett: en gjeldende linje som editoren IKKE sendte (skal ikke skje) beholdes uendret på
  // slutten, så en ingrediens aldri forsvinner stille om payloaden er ufullstendig.
  current.forEach((original, position) => {
    if (seen.has(position)) return;
    positionMap.set(position, ingredients.length);
    ingredients.push(original);
  });

  for (const add of additions) {
    if (
      !add.ingredientId ||
      !Number.isFinite(add.displayQuantity) ||
      add.displayQuantity <= 0 ||
      !DISPLAY_UNITS.has(add.displayUnit)
    ) {
      throw new Error("Ugyldig ny ingredienslinje.");
    }
    const facts = editFactsByIngredientId.get(add.ingredientId);
    if (!facts) throw new Error("Den nye ingrediensen finnes ikke i ingrediensregisteret.");
    if (!isUnitUsableForNewLine(add.displayUnit, facts)) {
      throw new Error(
        `Enheten «${add.displayUnit}» kan ikke brukes for «${nameByIngredientId.get(add.ingredientId) ?? add.ingredientId}».`,
      );
    }
    ingredients.push(
      buildAddedIngredientLine(
        {
          ingredientId: add.ingredientId,
          displayQuantity: add.displayQuantity,
          displayUnit: add.displayUnit,
          ...(add.note?.trim() ? { note: add.note.trim() } : {}),
        },
        facts,
      ),
    );
  }

  return { ingredients, positionMap };
}

/** Remapper stegenes posisjonsbaserte ingredient-refs etter fjerninger (refs til fjernede droppes). */
function remapStepRefs(
  steps: readonly RecipeStep[],
  positionMap: Map<number, number>,
): RecipeStep[] {
  return steps.map((step) => ({
    ...step,
    ingredientRefs: step.ingredientRefs.flatMap((ref) => {
      const next = positionMap.get(ref.recipeIngredientPosition);
      return next === undefined ? [] : [{ ...ref, recipeIngredientPosition: next }];
    }),
  }));
}

/**
 * Fletter editorens steg-payload med de gjeldende stegene: eksisterende steg beholder refs/beholdere/
 * avhengigheter/sensoriske signaler (per id); tekst/fase/utstyr/timer kommer fra editoren. Nye steg
 * bygges fra bunnen. Stegtypen holdes konsistent med fasen steget ble sluppet i.
 */
function mergeEditedSteps(
  currentSteps: readonly RecipeStep[],
  payload: readonly EditedStepPayload[],
): RecipeStep[] {
  const byId = new Map(currentSteps.map((step) => [step.id, step]));
  let isCookingStarted = false;
  return payload.map((edited, index) => {
    const existing = byId.get(edited.id);
    const baseKind: StepKind = existing?.kind ?? PHASE_DEFAULT_KIND[edited.phase] ?? "note";
    const kind = coerceKindForPhase(baseKind, edited.phase, isCookingStarted);
    isCookingStarted ||= edited.phase === "Tilbereding";
    const text = edited.text.trim();
    if (!text) throw new Error("Et steg kan ikke være tomt.");
    const timer =
      edited.timer === null
        ? undefined
        : edited.timer !== undefined
          ? {
              durationSeconds: Math.max(1, Math.round(edited.timer.durationSeconds)),
              label: edited.timer.label.trim() || text.slice(0, 40),
              optional: true,
            }
          : existing?.timer;
    return {
      id: existing?.id ?? edited.id,
      order: index,
      kind,
      text,
      ingredientRefs: existing?.ingredientRefs ?? [],
      equipment: edited.equipment.map((name) => name.trim()).filter((name) => name.length > 0),
      ...(timer ? { timer } : {}),
      introducesContainers: existing?.introducesContainers ?? [],
      usesContainerIds: existing?.usesContainerIds ?? [],
      dependsOn: existing?.dependsOn ?? [],
      ...(existing?.sensoryCue ? { sensoryCue: existing.sensoryCue } : {}),
    };
  });
}

/**
 * Lagrer admins redigering av en oppskrift, gjort direkte på oppskriftssiden (ADR 0152).
 *
 *  - Deterministiske endringer (mengder/enheter, fjerne/legge til kjente ingredienser, steg, utstyr,
 *    timere, detaljer) lagres UMIDDELBART som overlegg; skår regnes på nytt per forespørsel.
 *  - NY ingrediens som ikke finnes i databasen → hele ønsket sendes til agentene for kildebelagt
 *    innhenting, og oppskriften skjules midlertidig fra appen til admin viser den igjen.
 */
export async function saveRecipeAdminEdits(
  payload: RecipeAdminEditPayload,
): Promise<AdminEditResult> {
  await assertAdminAction();

  // Kandidat-redigering (ADR 0160): samme flate og samme overlegg-lagring, men basisoppskriften
  // leses fra fil-køen. «Ny ingrediens»-agentsporet er ikke tilgjengelig her – ukjente ingredienser
  // på en kandidat håndteres via problemkortene på vurderingssiden (velg match / legg inn data).
  const candidateId = payload.candidateId?.trim();
  if (candidateId && payload.newIngredients.length > 0) {
    return {
      ok: false,
      error:
        "Nye ingredienser som ikke finnes i registeret kan ikke legges til her mens oppskriften er til vurdering. Bruk problemkortene under oppskriften.",
    };
  }
  const state = candidateId
    ? await currentCandidateRecipeState(candidateId, payload.recipeId)
    : await currentRecipeState(payload.recipeId);
  if (!state) return { ok: false, error: "Fant ikke oppskriften." };
  const { recipe, existing } = state;
  // Samme utgangspunkt som editoren fikk? Ellers er linjeposisjonene og feltene utdaterte: avvis før
  // noe skrives (verken overlegg, innsending, skjuling eller audit).
  const currentSteps = resolveGuidedSteps(recipe);
  if (payload.baseFingerprint !== recipeEditFingerprint(recipe, currentSteps)) {
    return { ok: false, error: STALE_RECIPE_EDIT_MESSAGE };
  }

  let ingredients: RecipeIngredient[];
  let positionMap: Map<number, number>;
  try {
    ({ ingredients, positionMap } = buildEditedIngredients(
      recipe.ingredients,
      payload.lines,
      payload.additions,
    ));
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Ugyldig redigering." };
  }
  if (ingredients.length === 0 && payload.newIngredients.length === 0) {
    return { ok: false, error: "Oppskriften må ha minst én ingrediens." };
  }

  // ── Agent-sporet: nye ingredienser som må hentes inn kildebelagt ─────────────────────────────
  if (payload.newIngredients.length > 0) {
    const submissionRepo = getRecipeSubmissionRepository();
    if (!submissionRepo) {
      return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };
    }
    const editedStepTexts = payload.steps
      ?.map((step) => step.text.trim())
      .filter((text) => text.length > 0);
    const desiredSteps = editedStepTexts?.length ? editedStepTexts : recipe.steps;
    const rawText = buildRecipeEditSubmissionText({
      title: payload.details?.title?.trim() || recipe.title,
      slug: payload.slug,
      sourceLabel: recipe.source.publisher ?? recipe.source.title,
      ingredients: [
        ...ingredients.map(renderIngredientLine),
        ...payload.newIngredients.map(renderNewIngredientLine),
      ],
      equipment: payload.equipment ?? recipe.equipment,
      steps: desiredSteps,
      notes: payload.newIngredients.map(
        (request) =>
          `«${request.name}» er ny og finnes ikke i databasen ennå – hentes inn kildebelagt før den kan telle i skåring.`,
      ),
    });
    try {
      const submission = buildRecipeSubmission(
        {
          rawText,
          sourceTitle: recipe.title,
          note: `Admin-redigering av publisert oppskrift (${payload.slug}) med ny ingrediens.`,
          ...(await adminActor().then((actor) => (actor ? { submittedBy: actor } : {}))),
        },
        { id: randomUUID(), now: new Date().toISOString() },
      );
      await submissionRepo.create(submission);
    } catch {
      return { ok: false, error: "Klarte ikke å sende endringen til systemet. Prøv igjen." };
    }

    // Skjul oppskriften midlertidig (reversibelt): den skal ikke vises med en ingrediens vi ennå
    // ikke har data for. Admin kan vise den igjen når som helst fra oppskriftssiden.
    let hidden = false;
    const stateRepo = getRecipeAdminStateRepository();
    if (stateRepo) {
      try {
        const existingState = await stateRepo.findBySlug(payload.slug);
        const now = new Date().toISOString();
        if (existingState?.state !== "deleted") {
          await stateRepo.setState({
            recipeSlug: payload.slug,
            state: "hidden",
            note: "Skjult automatisk: venter på innhenting av ny ingrediens.",
            createdAt: existingState?.createdAt ?? now,
            updatedAt: now,
          });
          hidden = true;
        }
      } catch {
        // Innsendingen står; skjulingen er best-effort og rapporteres ærlig i svaret.
      }
    }
    revalidateRecipe(payload.slug);
    return { ok: true, outcome: "queued", hidden };
  }

  // ── Umiddelbart spor: deterministisk overlegg ────────────────────────────────────────────────
  const repo = getRecipeOverrideRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };

  // Steg: redigerte steg fra editoren, ellers gjeldende steg (bevares gjennom ingrediensendringer).
  // «Finn fram»-stegene bærer også posisjonsbaserte ingredient-refs (utledede steg refererer alle
  // linjene), så de remappes på lik linje med instruksjonsstegene.
  const positionsChanged =
    ingredients.length !== recipe.ingredients.length ||
    recipe.ingredients.some((line, i) => ingredients[i]?.ingredientId !== line.ingredientId);
  const gatherSteps = remapStepRefs(
    currentSteps.filter((step) => isGatherStep(step)),
    positionMap,
  );

  let structuredSteps: RecipeStep[] | undefined;
  try {
    if (payload.steps) {
      const merged = mergeEditedSteps(currentSteps, payload.steps);
      if (merged.length === 0) return { ok: false, error: "Oppskriften må ha minst ett steg." };
      structuredSteps = assembleEditedSteps(gatherSteps, remapStepRefs(merged, positionMap));
    } else if (existing?.presentation?.structuredSteps || positionsChanged) {
      // Bevar stegene gjennom ingrediensendringer: remap refs i stedet for å miste stegsettet.
      const instruction = currentSteps.filter((step) => !isGatherStep(step));
      structuredSteps = assembleEditedSteps(gatherSteps, remapStepRefs(instruction, positionMap));
    }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Ugyldig stegredigering." };
  }

  // Utstyr: redigert liste, ellers ev. eksisterende overstyring.
  const equipment = payload.equipment ?? existing?.presentation?.equipment;

  // Detaljer: lagre kun felter som AVVIKER fra den gjeldende oppskriften uten detalj-overstyring –
  // med eksisterende overstyring som grunnlag, så tidligere valg ikke mistes.
  const previousDetails = existing?.presentation?.details ?? {};
  const details = { ...previousDetails };
  if (payload.details) {
    const d = payload.details;
    if (d.title !== undefined && d.title.trim()) details.title = d.title.trim();
    if (d.description !== undefined) details.description = d.description.trim();
    if (d.servings !== undefined && Number.isInteger(d.servings) && d.servings > 0) {
      details.servings = d.servings;
    }
    if (d.totalTimeMinutes !== undefined) {
      // `null` persisteres eksplisitt: «fjern tiden» må overstyre en tid som finnes i bunten
      // (Codex P2 på #456) – å bare utelate feltet ville latt buntens tid skinne gjennom igjen.
      if (d.totalTimeMinutes === null) details.totalTimeMinutes = null;
      else if (Number.isInteger(d.totalTimeMinutes) && d.totalTimeMinutes > 0) {
        details.totalTimeMinutes = d.totalTimeMinutes;
      }
    }
  }
  const hasDetails = Object.keys(details).length > 0;

  const presentationInput = {
    ...(structuredSteps ? { structuredSteps } : {}),
    ...(equipment !== undefined ? { equipment } : {}),
    ...(hasDetails ? { details } : {}),
  };
  const presentation =
    Object.keys(presentationInput).length > 0
      ? RecipePresentationOverride.parse(presentationInput)
      : undefined;

  try {
    await repo.upsert({
      recipeId: payload.recipeId,
      ingredients,
      ...(presentation ? { presentation } : {}),
      ...(await adminActor().then((actor) => (actor ? { updatedBy: actor } : {}))),
    });
  } catch {
    return { ok: false, error: "Klarte ikke å lagre endringene. Prøv igjen." };
  }
  await appendOverrideAudit(
    "applied",
    { recipeId: payload.recipeId, ingredients, ...(presentation ? { presentation } : {}) },
    existing
      ? {
          ingredients: existing.ingredients,
          ...(existing.presentation ? { presentation: existing.presentation } : {}),
        }
      : null,
  );

  // Lagrede byttealternativer er nøklet på LINJEPOSISJON og må følge med når posisjonene endres –
  // ellers ville et alternativ plutselig stått under feil ingrediens. To spor (Codex P2 på #456):
  //  1. Alternativer for FJERNEDE linjer slettes radvis (deleteForRecipe har ingen posisjonssjekk
  //     og er alltid trygg).
  //  2. Alternativer som FLYTTER posisjon byttes atomisk via replaceForRecipe. Den validerer
  //     posisjonene mot databasens oppskriftsrader; for viste oppskrifter uten slike rader kaster
  //     den (alt-eller-ingenting – ingenting endres). Da varsler vi admin ÆRLIG i svaret i stedet
  //     for å svelge feilen stille, så alternativene kan rettes manuelt på linjene.
  let warning: string | undefined;
  // Kandidater har ingen lagrede byttealternativer (posisjonene valideres mot publiserte DB-rader),
  // så remappingen gjelder kun publiserte oppskrifter.
  if (positionsChanged && !candidateId) {
    try {
      const substitutionRepo = getIngredientSubstitutionRepository();
      if (substitutionRepo) {
        const storageId = mapRecipeId(payload.recipeId);
        const stored = await loadSubstitutionsForRecipe(storageId);
        const dropped = stored.filter(
          (substitution) => !positionMap.has(substitution.recipeIngredientPosition),
        );
        for (const substitution of dropped) {
          await substitutionRepo.deleteForRecipe(storageId, substitution.id);
        }
        const kept = stored.filter((substitution) =>
          positionMap.has(substitution.recipeIngredientPosition),
        );
        const needsMove = kept.some(
          (substitution) =>
            positionMap.get(substitution.recipeIngredientPosition) !==
            substitution.recipeIngredientPosition,
        );
        if (needsMove) {
          const remapped = kept.map((substitution) => ({
            ...substitution,
            recipeIngredientPosition: positionMap.get(substitution.recipeIngredientPosition)!,
          }));
          try {
            await substitutionRepo.replaceForRecipe(storageId, remapped);
          } catch {
            warning =
              "Byttealternativene på linjene kunne ikke flyttes automatisk. Åpne «Byttealternativer» på linjene det gjelder og legg dem inn på nytt.";
          }
        }
      }
    } catch {
      // Opplasting/lesing feilet helt – overlegget er fasit og allerede lagret; varsle ærlig.
      warning =
        "Byttealternativene på linjene kunne ikke oppdateres automatisk. Sjekk dem på linjene det gjelder.";
    }
  }

  if (candidateId) revalidatePath(`/admin/pipeline/${candidateId}`);
  else revalidateRecipe(payload.slug);
  return { ok: true, outcome: "saved", ...(warning ? { warning } : {}) };
}

/** Angre den siste lagrede redigeringen (gjenopprett forrige tilstand, eller tilbake til originalen). */
export async function undoLastRecipeEdit(input: {
  recipeId: string;
  slug: string;
}): Promise<AdminActionResult> {
  await assertAdminAction();
  const repo = getRecipeOverrideRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };

  const current = await repo.findByRecipeId(input.recipeId).catch(() => null);
  const plan = planOverrideUndo(
    await loadOverrideAuditForRecipe(input.recipeId),
    current
      ? {
          ingredients: current.ingredients,
          ...(current.presentation ? { presentation: current.presentation } : {}),
        }
      : null,
  );
  if (!plan) return { ok: false, error: "Det er ingen endring å angre." };

  try {
    if (plan.restoreTo === null) {
      await repo.delete(input.recipeId);
    } else {
      await repo.upsert({
        recipeId: input.recipeId,
        ingredients: plan.restoreTo.ingredients,
        ...(plan.restoreTo.presentation ? { presentation: plan.restoreTo.presentation } : {}),
      });
    }
  } catch {
    return { ok: false, error: "Klarte ikke å angre endringen. Prøv igjen." };
  }
  await appendOverrideAudit(
    "undone",
    {
      recipeId: input.recipeId,
      ingredients: plan.undone.ingredients,
      ...(plan.undone.presentation ? { presentation: plan.undone.presentation } : {}),
    },
    plan.restoreTo
      ? {
          ingredients: plan.restoreTo.ingredients,
          ...(plan.restoreTo.presentation ? { presentation: plan.restoreTo.presentation } : {}),
        }
      : null,
  );
  revalidateRecipe(input.slug);
  return { ok: true };
}

/** Skjul, vis igjen eller slett en oppskrift – admin-valgene nederst på oppskriftssiden (ADR 0085). */
export async function setRecipeVisibilityAction(input: {
  slug: string;
  action: "hide" | "restore" | "delete";
}): Promise<AdminActionResult> {
  await assertAdminAction();
  const slug = input.slug.trim();
  if (!slug) return { ok: false, error: "Ugyldig oppskrift." };
  const repo = getRecipeAdminStateRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };

  try {
    const existing = await repo.findBySlug(slug);
    if (input.action === "restore") {
      if (existing?.state === "deleted") {
        return { ok: false, error: "Oppskriften er slettet permanent og kan ikke gjenopprettes." };
      }
      await repo.deleteBySlug(slug);
    } else {
      const state: RecipeVisibilityState = input.action === "hide" ? "hidden" : "deleted";
      const now = new Date().toISOString();
      await repo.setState({
        recipeSlug: slug,
        state,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      });
    }
  } catch {
    return { ok: false, error: "Klarte ikke å lagre valget. Prøv igjen." };
  }
  revalidateRecipe(slug);
  return { ok: true };
}

// ── Substitusjoner (byttealternativer) per ingredienslinje, redigert på oppskriftssiden ──────────

// Substitusjoner lagres på SAMME nøkkel som visningen leser fra: den deterministiske fixture→uuid-en.
const mapRecipeId = createFixtureIdToUuidMapper();

// Standard kilde/confidence for admin-innlagte substitusjoner (provenance er ikke-forhandlelig, men
// admin skal ikke drive kilde-plumbing – manual_entry settes automatisk).
const ADMIN_SOURCE_TITLE = "Manuell admin-vurdering";
const ADMIN_DEFAULT_CONFIDENCE = 0.7;

/** Lagre byttealternativer for én ingredienslinje (ADR 0124), direkte fra oppskriftssiden. */
export async function saveLineSubstitution(input: {
  recipeId: string;
  slug: string;
  position: number;
  alternativeIds: string[];
  rationale?: string;
}): Promise<AdminActionResult> {
  await assertAdminAction();

  const recipeId = input.recipeId.trim();
  const seen = new Set<string>();
  const alternativeIds: string[] = [];
  for (const raw of input.alternativeIds ?? []) {
    const id = raw.trim();
    if (id.length === 0 || seen.has(id)) continue;
    seen.add(id);
    alternativeIds.push(id);
  }
  if (recipeId.length === 0 || !Number.isInteger(input.position) || input.position < 0) {
    return { ok: false, error: "Ugyldig oppskrift eller linje." };
  }
  if (alternativeIds.length === 0) {
    return { ok: false, error: "Velg minst én ingrediens å bytte til." };
  }
  if (alternativeIds.some((id) => !editFactsByIngredientId.has(id))) {
    return { ok: false, error: "En valgt ingrediens finnes ikke i ingrediensregisteret." };
  }
  const recipe = (await publishedRecipes()).find((candidate) => candidate.id === recipeId);
  if (!recipe) return { ok: false, error: "Fant ikke oppskriften." };
  if (input.position >= recipe.ingredients.length) {
    return { ok: false, error: "Ingredienslinjen finnes ikke i oppskriften." };
  }

  const repo = getIngredientSubstitutionRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };

  const storageId = mapRecipeId(recipeId);
  try {
    const substitution = buildIngredientSubstitution(
      {
        recipeId: storageId,
        recipeIngredientPosition: input.position,
        alternatives: alternativeIds.map((ingredientId) => ({ ingredientId })),
        ...(input.rationale?.trim() ? { rationale: input.rationale } : {}),
        confidence: ADMIN_DEFAULT_CONFIDENCE,
        sourceTitle: ADMIN_SOURCE_TITLE,
      },
      { id: randomUUID(), sourceId: randomUUID(), now: new Date().toISOString() },
    );
    await repo.addForRecipe(storageId, substitution);
  } catch {
    return { ok: false, error: "Klarte ikke å lagre byttealternativene." };
  }
  revalidateRecipe(input.slug);
  return { ok: true };
}

/** Fjern én substitusjon (atomisk enkeltrad-sletting) fra oppskriftssiden. */
export async function deleteLineSubstitution(input: {
  recipeId: string;
  slug: string;
  substitutionId: string;
}): Promise<AdminActionResult> {
  await assertAdminAction();
  const repo = getIngredientSubstitutionRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };
  try {
    await repo.deleteForRecipe(mapRecipeId(input.recipeId.trim()), input.substitutionId);
  } catch {
    return { ok: false, error: "Klarte ikke å fjerne byttealternativet." };
  }
  revalidateRecipe(input.slug);
  return { ok: true };
}
