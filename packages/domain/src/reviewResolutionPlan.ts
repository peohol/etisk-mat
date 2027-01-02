import { z } from "zod";
import {
  CanonicalUnit,
  DisplayUnit,
  displayToCanonical,
  hasDeterministicConversion,
} from "./units";
import {
  CoatingAssignment,
  coatingLinesUnchanged,
  coatingProblem,
  withCoatingRoles,
} from "./coating";
import { MeasuredAs } from "./cookedForm";
import { DecidedCookingWater } from "./cookingWater";
import { LineEdibleWeight } from "./edibleWeight";
import { buildEnteredEvidence, crossCheckEnteredNumber } from "./enteredEvidence";
import { isHttpUrl } from "./common";
import { Recipe, RecipeIngredient, UnspecifiedQuantityNote } from "./recipe";
import { PortionDecision } from "./recipePortions";
import {
  hasUndecidedServings,
  withApprovedServingsEstimate,
  withPortionDecision,
} from "./recipeServings";
import { checkSourceCorrection, SourceCorrection, withSourceText } from "./sourceCorrection";
import { standardPortionNote } from "./cookingFat";
import { gramsForServings } from "./standardPortion";
import { quantitiesNotHighestInRange, withSourceRange } from "./quantityCrossCheck";
import {
  lostSourceQuantities,
  lostSourceQuantityExplanation,
  withSourceOptional,
} from "./sourceQuantity";
import { EvidenceValueBasis, EvidenceValueUnit, type EvidenceItem } from "./evidence";
import type { NewRecipeSubmissionInput } from "./recipeSubmission";
import {
  decidedBeforeReopening,
  matchChoiceAppliesTo,
  resolutionAppliesToIssue,
  registeredIssuePosition,
  type ReviewIssue,
  type ReviewIssueKind,
  type ReviewResolution,
  type ReviewResolutionAction,
} from "./reviewIssue";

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
 * issuene: `set_quantity` (recipe_line → ny mengde + `requeue` for re-skåring mot den nye massen),
 * `remove` (recipe_line → fjern ingredienslinjen, ELLER equipment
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
  /** Ikke-blokkerende advarsel (f.eks. ADR 0101-kryssjekk fant ikke tallet i kildeutdraget). */
  warning?: string;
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
  /** Admin-innlagte bevis (`enter_data`) som skal persisteres av kalleren (kildebelagt, validert). */
  evidenceToWrite: EvidenceItem[];
  /**
   * Underoppskrifter (`incorporate_subrecipe`) admin har oppgitt – rå tekst som kalleren legger i
   * oppskrifts-innboksen (Fase 1) for egen pipeline-intak. Id/tidsstempler settes av kalleren.
   */
  subRecipeSubmissions: NewRecipeSubmissionInput[];
  /**
   * Lån av næring (`borrow_data`): kalleren slår opp kilde-ingrediensens næringsbevis og bygger lånte,
   * lavere-confidence bevis for mål-ingrediensen (selve oppslaget krever stores, derfor ikke her).
   */
  borrowNutritionRequests: { targetIngredientId: string; sourceIngredientId: string }[];
  /** Per-beslutning-utfall (rekkefølge som inn). */
  outcomes: ReviewResolutionOutcome[];
}

/**
 * Handlingene som forutsetter at kandidaten kjøres gjennom pipelinen PÅ NYTT for å ha effekt: de setter
 * `requeue = true` og/eller skriver oppskrift-/bevis-endringer som først blir korrekte ETTER en
 * re-skåring. På en kandidat som IKKE er re-inntakbar (f.eks. allerede publisert) ville de ellers
 * markert issuet `resolved` uten at re-inntaket faktisk skjedde – datahullet forsvinner da stille fra
 * admin-køen mens skåren står uendret (Codex, PR #500). Da holdes de igjen (fail-closed, ADR 0170).
 *
 * `dismiss`, `remove`, `edit_steps` og `incorporate_subrecipe` er bevisst IKKE her: de krever ikke
 * re-skåring for å ha sin effekt, og beholder uendret oppførsel uansett kandidatstatus.
 */
export const REQUEUE_DRIVEN_ACTIONS: ReadonlySet<ReviewResolutionAction> = new Set([
  "requeue",
  "set_quantity",
  "set_edible_weight",
  "set_coating",
  "correct_from_source",
  "accept_unspecified",
  "add_ingredient",
  "set_servings",
  "set_portions",
  "choose_match",
  "enter_data",
  "borrow_data",
  "link_subrecipe",
]);

/** Er handlingen avhengig av re-inntak/re-skåring for å ha effekt? Ren funksjon (jf. {@link REQUEUE_DRIVEN_ACTIONS}). */
export function isRequeueDrivenAction(action: ReviewResolutionAction): boolean {
  return REQUEUE_DRIVEN_ACTIONS.has(action);
}

/** Valg til {@link planReviewResolutions}. */
export interface PlanReviewResolutionsOptions {
  /**
   * Er kandidaten re-inntakbar for en ny pipeline-kjøring (needs_review → evidence_gathered)?
   * Requeue-drevne handlinger ({@link REQUEUE_DRIVEN_ACTIONS}) forutsetter re-skåring; er kandidaten
   * IKKE re-inntakbar (f.eks. allerede publisert), holdes de igjen (fail-closed, ADR 0170): issuet
   * forblir `open`, og ingen oppskrift-/bevis-endring som forutsetter re-skåring skrives. Ikke-
   * requeue-drevne handlinger (dismiss/remove/edit_steps/incorporate_subrecipe) er upåvirket. Default
   * `true` – uendret oppførsel for `needs_review`-kandidater og øvrige kallere.
   */
  canRequeue?: boolean;
}

function numberFrom(payload: Record<string, unknown> | undefined, key: string): number | undefined {
  const value = payload?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function stringFrom(payload: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = payload?.[key];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Bygger et admin-innlagt {@link EvidenceItem} for `enter_data` fra resolusjonens felter (eller en grunn
 * til at det ikke går). Tallet kryssjekkes deterministisk mot kildeutdraget (ADR 0101): et avvik gir en
 * ikke-blokkerende `warning` (legitim omregning skal ikke stoppes – mistransfer løftes for admin).
 */
function buildEnterDataEvidence(
  ingredientId: string,
  freeText: string,
  payload: Record<string, unknown> | undefined,
  now: string,
): { evidence: EvidenceItem; warning?: string } | { reason: string } {
  const value = numberFrom(payload, "value");
  const unit = EvidenceValueUnit.safeParse(payload?.["valueUnit"]);
  const basis = EvidenceValueBasis.safeParse(payload?.["valueBasis"]);
  const sourceTitle = stringFrom(payload, "sourceTitle");
  if (value === undefined || !unit.success || !basis.success || sourceTitle === undefined) {
    return {
      reason:
        "enter_data krever value (tall), valueUnit, valueBasis og sourceTitle i structuredPayload.",
    };
  }
  const sourceUrl = stringFrom(payload, "sourceUrl");
  if (sourceUrl !== undefined && !isHttpUrl(sourceUrl)) {
    return { reason: "Kilde-URL må være en http(s)-adresse." };
  }
  const confidence = numberFrom(payload, "confidence");
  if (confidence !== undefined && (confidence < 0 || confidence > 1)) {
    return { reason: "confidence må være i [0, 1]." };
  }
  const claim = stringFrom(payload, "claim");
  const check = crossCheckEnteredNumber(freeText, value);
  let evidence: EvidenceItem;
  try {
    evidence = buildEnteredEvidence(
      {
        ingredientId,
        value,
        valueUnit: unit.data,
        valueBasis: basis.data,
        freeText,
        sourceTitle,
        ...(sourceUrl !== undefined ? { sourceUrl } : {}),
        ...(claim !== undefined ? { claim } : {}),
        ...(confidence !== undefined ? { confidence } : {}),
      },
      { now, crossCheckMatched: check.matched },
    );
  } catch (error) {
    return { reason: error instanceof Error ? error.message : "Ugyldig bevis." };
  }
  return {
    evidence,
    ...(check.matched
      ? {}
      : {
          warning: `Tallet ${value} ble ikke gjenfunnet i kildeutdraget – kontroller avlesning/omregning (ADR 0101).`,
        }),
  };
}

/** Bygger den korrigerte ingredienslinjen for `set_quantity` (eller en grunn til at den ikke går). */
function buildQuantityLine(
  existing: RecipeIngredient,
  payload: Record<string, unknown> | undefined,
  kind: ReviewIssueKind,
  servings: number,
): { line: RecipeIngredient } | { reason: string } {
  const displayQuantity = numberFrom(payload, "displayQuantity");
  const unit = DisplayUnit.safeParse(payload?.["displayUnit"]);
  if (displayQuantity === undefined || displayQuantity <= 0 || !unit.success) {
    return {
      reason:
        "set_quantity krever gyldig displayQuantity (> 0) og displayUnit i structuredPayload.",
    };
  }
  const displayUnit = unit.data;

  // Ris og pasta (#932): bare svaret på om mengden er målt før eller etter koking er nytt.
  if (kind === "uncertain_cooked_amount") {
    const measuredAs = MeasuredAs.safeParse(payload?.["measuredAs"]);
    const isUnchanged =
      displayQuantity === existing.displayQuantity && displayUnit === existing.displayUnit;
    return measuredAs.success && isUnchanged
      ? { line: { ...existing, measuredAs: measuredAs.data } }
      : { reason: "set_quantity krever measuredAs (cooked eller dry) og linjens mengde uendret." };
  }

  const next: Record<string, unknown> = { ...existing };
  delete next.unspecifiedQuantity;
  delete next.unspecifiedAccepted;
  next.optional = false;
  next.displayQuantity = displayQuantity;
  delete next.displayQuantityMin; // settes på nytt fra kildelinjen under
  delete next.edibleWeight; // gjaldt den forrige vekten og må avgjøres på nytt
  // Om mengden er målt før eller etter koking, gjaldt også den forrige mengden (#932).
  delete next.measuredAs;
  // En ny mengde er bare en standardporsjon per person når koden har regnet den ut slik.
  const gramPerServing = numberFrom(payload, "gramPerServing");
  if (gramPerServing === undefined) delete next.gramPerServing;
  else if (displayUnit !== "g" || displayQuantity !== gramsForServings(gramPerServing, servings)) {
    return {
      reason: `Mengden er regnet for et annet antall porsjoner enn oppskriften har nå (${servings}).`,
    };
  } else next.gramPerServing = gramPerServing;
  next.displayUnit = displayUnit;
  if (displayUnit !== "stk")
    delete next.countedUnit; // countedUnit gir bare mening for stk (ADR 0006)
  else next.countedUnit ??= stringFrom(payload, "countedUnit");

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
  // En standardporsjon er et anslag, og leseren skal se det (#770).
  if (next.gramPerServing !== undefined) next.note = standardPortionNote(stringFrom(next, "note"));

  const parsed = RecipeIngredient.safeParse(next);
  if (!parsed.success) {
    return {
      reason: `Den oppdaterte linjen er ugyldig: ${parsed.error.issues[0]?.message ?? "ukjent feil"}`,
    };
  }
  return { line: withSourceOptional(withSourceRange(parsed.data)) };
}

/**
 * Bygger linjen for `add_ingredient`: en ingrediens kilden bruker, men som mangler på listen (#769).
 * Mengden går gjennom samme bygging som `set_quantity`. Linjen er garnityr når resten av delen er det.
 */
function buildAddedLine(
  ingredients: readonly RecipeIngredient[],
  payload: Record<string, unknown> | undefined,
  kind: ReviewIssueKind,
  servings: number,
): { line: RecipeIngredient } | { reason: string } {
  const ingredientId = stringFrom(payload, "ingredientId");
  if (ingredientId === undefined) {
    return { reason: "add_ingredient krever ingredientId i structuredPayload." };
  }
  const section = stringFrom(payload, "section");
  const sameSection = ingredients.filter((line) => line.section === section);
  if (sameSection.some((line) => line.ingredientId === ingredientId)) {
    return { reason: "Ingrediensen står alt i denne delen av oppskriften." };
  }
  const sourceLine = stringFrom(payload, "sourceLine");
  return buildQuantityLine(
    {
      ingredientId,
      confirmedIngredientId: ingredientId,
      optional: false,
      ...(section !== undefined ? { section } : {}),
      ...(section !== undefined && sameSection.length > 0 && sameSection.every((l) => l.isGarnish)
        ? { isGarnish: true }
        : {}),
      ...(sourceLine !== undefined ? { sourceLines: [sourceLine] } : {}),
    },
    payload,
    kind,
    servings,
  );
}

/**
 * Bygger linjen for `correct_from_source` (#881). Bare det rettelsen oppgir, endres. Regner koden ut en andel
 * av mengden, følger vekten av telte stykker med («4 stk, 672 g» → «2 stk, 336 g»).
 */
function buildCorrectedLine(
  existing: RecipeIngredient,
  { note, displayQuantity, displayUnit }: SourceCorrection,
  sourceText: string,
  share: number | undefined,
  kind: ReviewIssueKind,
  servings: number,
): { line: RecipeIngredient } | { reason: string } {
  const notePayload = note !== undefined ? { note } : {};
  if (displayQuantity === undefined) {
    const { note: previous, ...rest } = existing;
    const next = note === undefined ? previous : note.trim() || undefined;
    return { line: { ...rest, ...(next !== undefined ? { note: next } : {}) } };
  }
  const { canonicalQuantity, canonicalUnit } = existing;
  const built = buildQuantityLine(
    existing,
    {
      displayQuantity,
      displayUnit,
      ...notePayload,
      ...(share !== undefined && canonicalQuantity !== undefined
        ? { canonicalQuantity: canonicalQuantity * share, canonicalUnit }
        : {}),
    },
    kind,
    servings,
  );
  return "reason" in built ? built : { line: withSourceText(built.line, sourceText) };
}

/** Notatet med sorten kilden navngir, først («serrano, begynn med 3»), så den vises ved navnet. */
function withVariety(note: string | undefined, variety: string | undefined): string | undefined {
  if (variety === undefined || note?.toLowerCase().includes(variety.toLowerCase())) return note;
  return note === undefined ? variety : `${variety}, ${note}`;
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
  options: PlanReviewResolutionsOptions = {},
): ReviewResolutionPlan {
  const canRequeue = options.canRequeue ?? true;
  const issueById = new Map(issues.map((issue) => [issue.id, issue]));
  const nextIngredients = [...recipe.ingredients];
  let nextEquipment = [...recipe.equipment];
  let equipmentChanged = false;
  let nextSteps = recipe.steps;
  let stepsEdited = false;
  let stepsInvalidated = false;
  const removeIndices = new Set<number>();
  const removedIssueIds = new Set<string>();
  const outcomes: ReviewResolutionOutcome[] = [];
  const resolvedIssueIds: string[] = [];
  const dismissedIssueIds: string[] = [];
  const evidenceToWrite: EvidenceItem[] = [];
  const subRecipeSubmissions: NewRecipeSubmissionInput[] = [];
  const borrowNutritionRequests: { targetIngredientId: string; sourceIngredientId: string }[] = [];
  let requeue = false;
  let recipeChanged = false;
  let approvedServings: number | undefined;
  let portionDecision: PortionDecision | undefined;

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
    if (decidedBeforeReopening(resolution, issue)) {
      skip(
        issueId,
        action,
        "Problemet er åpnet på nytt etter beslutningen, så det må avgjøres igjen.",
      );
      continue;
    }
    // Problemets id er et linjenummer, og en annen ingrediens kan ha overtatt linjen (#943).
    const line =
      issue.linePosition === undefined ? undefined : recipe.ingredients[issue.linePosition];
    if (
      !resolutionAppliesToIssue(resolution, issue) ||
      (line !== undefined &&
        (line.ingredientId !== issue.ingredientId ||
          !matchChoiceAppliesTo(resolution.structuredPayload, line)))
    ) {
      skip(
        issueId,
        action,
        `${action}: beslutningen gjelder en annen linje eller et eldre problem, så dette må vurderes på nytt.`,
      );
      continue;
    }
    // Fail-closed (ADR 0170): en requeue-drevet beslutning kan bare markeres resolved dersom retten
    // faktisk kan kjøres gjennom pipelinen på nytt. Er kandidaten ikke re-inntakbar (f.eks. publisert),
    // holdes beslutningen igjen – ellers ville issuet forsvunnet fra admin-køen uten at re-inntaket
    // skjedde (datahull maskert, Codex PR #500). Ikke-requeue-drevne handlinger går som før.
    if (!canRequeue && isRequeueDrivenAction(action)) {
      skip(
        issueId,
        action,
        `Handlingen '${action}' krever at retten kjøres gjennom pipelinen på nytt, men kandidaten er ikke re-inntakbar nå. Beslutningen holdes igjen (fail-closed) så datahullet ikke skjules.`,
      );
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
        const built = buildQuantityLine(
          existing,
          resolution.structuredPayload,
          issue.kind,
          recipe.servings,
        );
        if ("reason" in built) {
          skip(issueId, action, built.reason);
          break;
        }
        // Oppgir kilden et intervall, gjelder høyeste verdi, uansett hvem som setter mengden (#616). Hele
        // oppskriften vurderes, fordi en annen linje fra samme kildelinje kan være den intervallet gjelder.
        const notHighest = quantitiesNotHighestInRange(
          nextIngredients.map((line, position) => (position === linePosition ? built.line : line)),
        ).get(linePosition);
        if (notHighest !== undefined) {
          skip(issueId, action, notHighest.explanation);
          break;
        }
        nextIngredients[linePosition] = built.line;
        recipeChanged = true;
        // En ny mengde endrer linjens MASSE, som alle masse-vektede skårer bygger på (næring/miljø/pris).
        // Be derfor om re-kjøring så retten re-skåres mot den nye mengden FØR den kan publiseres – ellers
        // ville `apply-recipe-reviews` publisert skårer beregnet uten (eller med feil) masse for linjen.
        // Kritisk for mal-uten-mengder-ruten (ADR 0163/0164): der har kandidaten ingen skårer i det hele
        // tatt (den gikk canonicalized → needs_review), så set_quantity + requeue er nettopp det som tar
        // den gjennom bevis → skåring → review for første gang.
        requeue = true;
        resolvedIssueIds.push(issueId);
        outcomes.push({ issueId, action, applied: true });
        break;
      }
      case "set_edible_weight": {
        // Hvor mye av den oppgitte vekten som spises (#868). Andelen kommer fra Matvaretabellen eller, for
        // hermetikk, fra en butikkvare (#910), slått opp av koden da forslaget ble lagt frem. Næring, klima og pris endres, så retten skåres på nytt.
        const linePosition = requireLine(issue);
        const existing = linePosition !== undefined ? nextIngredients[linePosition] : undefined;
        const { fraction, foodId, productEan } = resolution.structuredPayload ?? {};
        const water = DecidedCookingWater.safeParse(resolution.structuredPayload?.["cookingWater"]);
        // Vann som kan være kokevann (#1121): svaret er om det helles av, ikke en andel.
        if (linePosition !== undefined && existing !== undefined && water.success) {
          nextIngredients[linePosition] = {
            ...existing,
            cookingWater: { use: water.data, decided: true },
          };
          recipeChanged = true;
          requeue = true;
          resolvedIssueIds.push(issueId);
          outcomes.push({ issueId, action, applied: true });
          break;
        }
        const weight = LineEdibleWeight.safeParse({ fraction, foodId, productEan });
        if (linePosition === undefined || existing?.canonicalUnit !== "g") {
          skip(issueId, action, "set_edible_weight krever en linje med vekt i gram.");
          break;
        }
        const hasSource =
          weight.success &&
          (weight.data.fraction === 1 ||
            (weight.data.foodId ?? weight.data.productEan) !== undefined);
        if (!weight.success || !hasSource) {
          skip(
            issueId,
            action,
            "set_edible_weight krever fraction (over 0, høyst 1), og foodId eller productEan når andelen er under 1.",
          );
          break;
        }
        nextIngredients[linePosition] = { ...existing, edibleWeight: weight.data };
        recipeChanged = true;
        requeue = true;
        resolvedIssueIds.push(issueId);
        outcomes.push({ issueId, action, applied: true });
        break;
      }
      case "set_coating": {
        // Hvilke linjer som er maten, melet og strøet i en panering (#869). Bare rollene lagres; hvor mye som
        // fester seg, regnes ut ved hver skåring.
        const roles = CoatingAssignment.array()
          .min(1)
          .safeParse(resolution.structuredPayload?.["assignments"]);
        const problem = roles.success
          ? coatingProblem(roles.data)
          : "set_coating krever rollene i assignments.";
        if (!roles.success || problem !== null) {
          skip(issueId, action, problem ?? "set_coating er ugyldig.");
          break;
        }
        // Hver rolle gjelder linjen den ble valgt for. Er en linje endret imens, avgjøres alt på nytt.
        if (!coatingLinesUnchanged(roles.data, nextIngredients)) {
          skip(
            issueId,
            action,
            "set_coating: linjene er endret siden avgjørelsen, så paneringen må vurderes på nytt.",
          );
          break;
        }
        nextIngredients.splice(
          0,
          nextIngredients.length,
          ...withCoatingRoles(nextIngredients, roles.data),
        );
        recipeChanged = true;
        requeue = true;
        resolvedIssueIds.push(issueId);
        outcomes.push({ issueId, action, applied: true });
        break;
      }
      case "correct_from_source": {
        // Et avvik Dev har funnet mellom oppskriften og kilden (#881): notat, mengde og steg rettes samlet,
        // etter kildens ord slik de er registrert på problemet. Reglene for tall står i `checkSourceCorrection`.
        const sourceText = stringFrom(issue.context, "sourceText");
        const correction = SourceCorrection.safeParse(resolution.structuredPayload);
        if (issue.kind !== "source_deviation" || sourceText === undefined || !correction.success) {
          skip(
            issueId,
            action,
            "correct_from_source krever et registrert avvik med kildens ord, og et gyldig notat, mengde eller steg.",
          );
          break;
        }
        const linePosition = requireLine(issue);
        const existing = linePosition !== undefined ? nextIngredients[linePosition] : undefined;
        // Linjenummeret kan være overtatt av en annen linje. Da rettes ingenting.
        if (
          linePosition !== undefined &&
          (existing === undefined ||
            existing.ingredientId !== issue.ingredientId ||
            registeredIssuePosition(issue, recipe.ingredients) !== linePosition)
        ) {
          skip(
            issueId,
            action,
            "correct_from_source: linjen avviket ble registrert på, er endret, borte eller ikke til å skille fra en annen. Avviket må registreres på nytt.",
          );
          break;
        }
        const { steps } = correction.data;
        const checked = checkSourceCorrection(
          correction.data,
          sourceText,
          { ingredients: nextIngredients, steps: nextSteps },
          existing,
        );
        if (!checked.ok) {
          skip(issueId, action, checked.problem);
          break;
        }
        if (existing !== undefined && linePosition !== undefined) {
          const { quantity } = checked;
          const built = buildCorrectedLine(
            existing,
            correction.data,
            sourceText,
            quantity?.method === "source_share" ? quantity.factor : undefined,
            issue.kind,
            recipe.servings,
          );
          if ("reason" in built) {
            skip(issueId, action, built.reason);
            break;
          }
          const notHighest = quantity
            ? quantitiesNotHighestInRange(
                nextIngredients.map((line, position) =>
                  position === linePosition ? built.line : line,
                ),
              ).get(linePosition)
            : undefined;
          if (notHighest !== undefined) {
            skip(issueId, action, notHighest.explanation);
            break;
          }
          nextIngredients[linePosition] = built.line;
        }
        if (steps !== undefined) {
          nextSteps = steps;
          stepsEdited = true;
        } else {
          // De veiledede stegene kan gjengi notatet og mengden, så de lages på nytt.
          stepsInvalidated = true;
        }
        recipeChanged = true;
        requeue = true;
        resolvedIssueIds.push(issueId);
        outcomes.push({ issueId, action, applied: true });
        break;
      }
      case "add_ingredient": {
        // Linjen legges alltid sist, så posisjonene til de andre linjene (og problemene som peker på dem)
        // står. Visningen grupperer etter del. Stegene lages på nytt, så de kan vise til den nye linjen.
        const built =
          issue.kind === "missing_ingredient"
            ? buildAddedLine(
                nextIngredients,
                resolution.structuredPayload,
                issue.kind,
                recipe.servings,
              )
            : { reason: "add_ingredient gjelder bare en manglende ingrediens." };
        if ("reason" in built) {
          skip(issueId, action, built.reason);
          break;
        }
        const notHighest = quantitiesNotHighestInRange([...nextIngredients, built.line]).get(
          nextIngredients.length,
        );
        if (notHighest !== undefined) {
          skip(issueId, action, notHighest.explanation);
          break;
        }
        nextIngredients.push(built.line);
        stepsInvalidated = true;
        recipeChanged = true;
        requeue = true;
        resolvedIssueIds.push(issueId);
        outcomes.push({ issueId, action, applied: true });
        break;
      }
      case "accept_unspecified": {
        // Redaksjonen har bestemt at linjen kan stå uten mengde (ADR 0184): markeres som godtatt, og
        // notatet settes til en av de faste formuleringene når det er oppgitt. requeue ⇒ gaten vurderer
        // retten på nytt uten blokkeren.
        const linePosition = requireLine(issue);
        const existing = linePosition !== undefined ? nextIngredients[linePosition] : undefined;
        if (linePosition === undefined || existing === undefined) {
          skip(
            issueId,
            action,
            "accept_unspecified krever et åpent recipe_line-issue med gyldig linje.",
          );
          break;
        }
        if (!existing.unspecifiedQuantity) {
          skip(issueId, action, "accept_unspecified gjelder bare en linje uten mengde.");
          break;
        }
        const lostSourceLine = lostSourceQuantities(nextIngredients).get(linePosition);
        if (lostSourceLine !== undefined) {
          skip(issueId, action, lostSourceQuantityExplanation(lostSourceLine));
          break;
        }
        const note = UnspecifiedQuantityNote.safeParse(resolution.structuredPayload?.["note"]);
        if (resolution.structuredPayload?.["note"] !== undefined && !note.success) {
          skip(
            issueId,
            action,
            `accept_unspecified: notatet må være en av ${UnspecifiedQuantityNote.options.map((item) => `«${item}»`).join(", ")}.`,
          );
          break;
        }
        // Et eksisterende notat («finhakket», «eller oregano og pepper») overskrives aldri: den faste
        // formuleringen erstatter bare et tomt notat eller en annen fast formulering, og settes ellers
        // foran («etter smak, eller oregano og pepper»). En valgfri linje er fortsatt valgfri.
        const nextNote = !note.success
          ? existing.note
          : existing.note === undefined || UnspecifiedQuantityNote.safeParse(existing.note).success
            ? note.data
            : existing.note.startsWith(note.data)
              ? existing.note
              : `${note.data}, ${existing.note}`;
        nextIngredients[linePosition] = RecipeIngredient.parse({
          ...existing,
          unspecifiedAccepted: true,
          ...(nextNote !== undefined ? { note: nextNote } : {}),
        });
        recipeChanged = true;
        requeue = true;
        resolvedIssueIds.push(issueId);
        outcomes.push({ issueId, action, applied: true });
        break;
      }
      case "set_servings": {
        // Kilden oppgir ikke antallet (#674): et anslag settes og merkes som godkjent. Tallene per porsjon
        // endres, så retten skåres på nytt.
        const servings = numberFrom(resolution.structuredPayload, "servings");
        if (issue.kind !== "missing_servings" || !hasUndecidedServings(recipe)) {
          skip(
            issueId,
            action,
            "set_servings gjelder bare når kilden ikke oppgir antall porsjoner.",
          );
          break;
        }
        if (servings === undefined || !Number.isInteger(servings) || servings < 1) {
          skip(issueId, action, "set_servings krever servings (helt tall, minst 1).");
          break;
        }
        approvedServings = servings;
        recipeChanged = true;
        requeue = true;
        resolvedIssueIds.push(issueId);
        outcomes.push({ issueId, action, applied: true });
        break;
      }
      case "set_portions": {
        // Om antallet følger regelen, er kontrollert da forslaget ble laget (`portionDecisionProblem`), og kontrolleres igjen
        // når oppskriften kjøres på nytt. Et nytt antall endrer tallene per porsjon.
        const decision = PortionDecision.safeParse(resolution.structuredPayload);
        if (issue.kind !== "unreviewed_portions" || !decision.success) {
          skip(issueId, action, "set_portions krever en gyldig vurdering av porsjonene.");
          break;
        }
        portionDecision = decision.data;
        recipeChanged = true;
        requeue = true;
        resolvedIssueIds.push(issueId);
        outcomes.push({ issueId, action, applied: true });
        break;
      }
      case "choose_match": {
        // Usikker ingrediens-match (uncertain_ingredient_match): admin velger riktig kanonisk
        // ingrediens. Vi re-nøkler linjens `ingredientId` til den valgte; mengde/note/valgfri-felt
        // beholdes uendret. requeue ⇒ re-skåring mot den NYE ingrediensens bevis (ny næring/miljø/pris/
        // velferd). Apply-laget er rent (ingen stores), så vi validerer ikke at id-en finnes i korpuset –
        // gjør den ikke det, faller kandidaten til blocked_on_ingredients ved re-skåring (eksisterende
        // håndtering), og admin får et tydelig signal.
        //
        // Velges ingrediensen linjen alt har, bekreftes koblingen (#713): oppskriften er ellers uendret.
        // Valget merkes på linjen i begge tilfeller, så neste kjøring ikke spør om det samme igjen.
        const linePosition = requireLine(issue);
        const existing = linePosition !== undefined ? nextIngredients[linePosition] : undefined;
        if (linePosition === undefined || existing === undefined) {
          skip(issueId, action, "choose_match krever et åpent recipe_line-issue med gyldig linje.");
          break;
        }
        const matchedIngredientId = stringFrom(resolution.structuredPayload, "matchedIngredientId");
        if (matchedIngredientId === undefined) {
          skip(
            issueId,
            action,
            "choose_match krever matchedIngredientId (ikke-tom streng) i structuredPayload.",
          );
          break;
        }
        const confirms = matchedIngredientId === existing.ingredientId;
        if (confirms && issue.kind !== "uncertain_ingredient_match") {
          skip(
            issueId,
            action,
            "choose_match: den valgte ingrediensen er allerede linjens ingrediens.",
          );
          break;
        }
        const note = withVariety(
          existing.note,
          stringFrom(resolution.structuredPayload, "variety"),
        );
        const rekeyed: RecipeIngredient = {
          ...existing,
          ...(note !== undefined ? { note } : {}),
          ingredientId: matchedIngredientId,
          confirmedIngredientId: matchedIngredientId,
        };
        // Andelen som spises, gjaldt den forrige ingrediensen (#868).
        if (!confirms) delete rekeyed.edibleWeight;
        // `stk`-masse er INGREDIENS-avhengig (standardvekt `gramPerPiece`): en kanonisk masse på linjen
        // er regnet for den FORRIGE ingrediensen. La den stå, og re-skåringen ville brukt den gamle
        // (f.eks. løk skåret med hvitløk-gram). Nullstill den for `stk` så `resolveIngredientMassGrams`
        // regner massen på nytt fra den NYE ingrediensens standardvekt (eller degraderer ærlig til
        // «mangler kanonisk masse»). `g`/`ml` er ingrediens-uavhengige (ml→g slår opp tetthet på nytt)
        // og beholdes. Codex P2.
        if (!confirms && rekeyed.displayUnit === "stk") {
          delete rekeyed.canonicalQuantity;
          delete rekeyed.canonicalUnit;
        }
        nextIngredients[linePosition] = rekeyed;
        recipeChanged = true;
        requeue = true;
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
            skip(
              issueId,
              action,
              "remove krever et åpent equipment-issue med et utstyr som finnes i lista.",
            );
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
          skip(
            issueId,
            action,
            "remove krever et åpent recipe_line- eller equipment-issue med gyldig mål.",
          );
          break;
        }
        removeIndices.add(linePosition);
        removedIssueIds.add(issueId);
        resolvedIssueIds.push(issueId);
        outcomes.push({ issueId, action, applied: true });
        break;
      }
      case "enter_data": {
        // Admin fyller et datahull (manglende miljø/pris/velferd/næring) med et kildebelagt tall.
        // Beviset bygges + valideres deterministisk (ADR 0113) og kryssjekkes mot kildeutdraget
        // (ADR 0101); selve persisteringen gjør kalleren via `plan.evidenceToWrite`.
        const ingredientId = issue.ingredientId;
        if (ingredientId === undefined) {
          skip(
            issueId,
            action,
            "enter_data krever et issue knyttet til en ingrediens (ingredientId).",
          );
          break;
        }
        if (resolution.freeText === undefined) {
          skip(issueId, action, "enter_data krever freeText (rå kildeutdrag) for kryssjekken.");
          break;
        }
        const built = buildEnterDataEvidence(
          ingredientId,
          resolution.freeText,
          resolution.structuredPayload,
          now,
        );
        if ("reason" in built) {
          skip(issueId, action, built.reason);
          break;
        }
        evidenceToWrite.push(built.evidence);
        // Nytt bevis gjør de eksisterende skårene utdaterte: be om re-kjøring så kandidaten re-skåres
        // mot det fylte hullet før den kan publiseres (ellers ville `apply-recipe-reviews` publisert
        // skårer beregnet FØR beviset fantes). Code-review-funn (Codex P2), ADR 0113.
        requeue = true;
        resolvedIssueIds.push(issueId);
        outcomes.push({
          issueId,
          action,
          applied: true,
          ...(built.warning !== undefined ? { warning: built.warning } : {}),
        });
        break;
      }
      case "borrow_data": {
        // Lån næring fra en lignende ingrediens admin oppgir (id i `freeText`). Selve oppslaget +
        // bygging av lånte, lavere-confidence bevis gjør kalleren (krever stores). requeue ⇒ re-skåring.
        const targetIngredientId = issue.ingredientId;
        if (targetIngredientId === undefined) {
          skip(
            issueId,
            action,
            "borrow_data krever et issue knyttet til en ingrediens (ingredientId).",
          );
          break;
        }
        const sourceIngredientId = resolution.freeText?.trim();
        if (sourceIngredientId === undefined || sourceIngredientId.length === 0) {
          skip(
            issueId,
            action,
            "borrow_data krever freeText: id-en til ingrediensen det lånes fra.",
          );
          break;
        }
        if (sourceIngredientId === targetIngredientId) {
          skip(issueId, action, "borrow_data kan ikke låne fra ingrediensen selv.");
          break;
        }
        borrowNutritionRequests.push({ targetIngredientId, sourceIngredientId });
        requeue = true;
        resolvedIssueIds.push(issueId);
        outcomes.push({ issueId, action, applied: true });
        break;
      }
      case "incorporate_subrecipe": {
        // Sammensatt «ingrediens» som egentlig er en egen rett: admin oppgir underoppskriftens tekst.
        // Vi legger den i oppskrifts-innboksen (Fase 1, RecipeSubmission) for egen pipeline-intak, med
        // provenance tilbake til foreldreoppskriften. Selve INNFLETTINGEN av underoppskriftens skår i
        // foreldreretten (CLAUDE.md-prinsipp 8) er dypere, senere arbeid (ADR 0114).
        if (resolution.freeText === undefined) {
          skip(issueId, action, "incorporate_subrecipe krever freeText (underoppskriftens tekst).");
          break;
        }
        const rawIngredientName = issue.context?.["ingredientName"];
        const ingredientName =
          typeof rawIngredientName === "string" && rawIngredientName.length > 0
            ? rawIngredientName
            : (issue.ingredientId ?? "ukjent ingrediens");
        subRecipeSubmissions.push({
          rawText: resolution.freeText,
          ...(resolution.reviewedBy !== undefined ? { submittedBy: resolution.reviewedBy } : {}),
          note: `Underoppskrift for «${ingredientName}» i oppskrift ${recipe.id} (composite_ingredient ${issueId}).`,
        });
        resolvedIssueIds.push(issueId);
        outcomes.push({ issueId, action, applied: true });
        break;
      }
      case "link_subrecipe": {
        // Admin-bekreftet lenking (ADR 0121): koble en sammensatt linje til en publisert underoppskrift.
        // Vi setter `subRecipeId` på linjen (ingredientId beholdes som plassholder/visningsidentitet,
        // ADR 0120); requeue ⇒ re-skåring flater nå ut underoppskriftens råvarer (prinsipp 8). Rent
        // apply-lag (ingen stores), så vi validerer ikke at id-en finnes i korpuset – gjør den ikke det,
        // hopper utflatingen over den med en caveat ved re-skåring og admin får et tydelig signal (samme
        // mønster som choose_match, ADR 0117).
        const linePosition = requireLine(issue);
        const existing = linePosition !== undefined ? nextIngredients[linePosition] : undefined;
        if (linePosition === undefined || existing === undefined) {
          skip(
            issueId,
            action,
            "link_subrecipe krever et åpent recipe_line-issue med gyldig linje.",
          );
          break;
        }
        const subRecipeId = stringFrom(resolution.structuredPayload, "subRecipeId");
        if (subRecipeId === undefined) {
          skip(
            issueId,
            action,
            "link_subrecipe krever subRecipeId (ikke-tom streng) i structuredPayload.",
          );
          break;
        }
        if (subRecipeId === recipe.id) {
          skip(
            issueId,
            action,
            "link_subrecipe: en oppskrift kan ikke være sin egen underoppskrift.",
          );
          break;
        }
        if (existing.subRecipeId === subRecipeId) {
          skip(
            issueId,
            action,
            "link_subrecipe: linjen er allerede koblet til denne underoppskriften.",
          );
          break;
        }
        const linked = RecipeIngredient.safeParse({ ...existing, subRecipeId });
        if (!linked.success) {
          skip(
            issueId,
            action,
            `Den lenkede linjen er ugyldig: ${linked.error.issues[0]?.message ?? "ukjent feil"}`,
          );
          break;
        }
        nextIngredients[linePosition] = linked.data;
        recipeChanged = true;
        requeue = true;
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

  // Antallet settes før linjer fjernes, fordi stegene peker på posisjonene i den opprinnelige lista.
  let planned: Recipe = { ...recipe, ingredients: nextIngredients };
  if (approvedServings !== undefined) {
    planned = withApprovedServingsEstimate(planned, approvedServings);
  }
  if (portionDecision !== undefined) planned = withPortionDecision(planned, portionDecision);
  // Fjerning forskyver ingredienslinjenes POSISJONER, som `structuredSteps[].ingredientRefs` peker på
  // (ADR 0104). Da blir de strukturerte stegene stale; vi dropper dem heller enn å re-mappe (visning/
  // matlaging faller tilbake til deterministisk utledede steg, og pipelinen re-genererer dem
  // autoritativt ved neste kjøring).
  if (removeIndices.size > 0) {
    const remaining = planned.ingredients.filter((_, index) => !removeIndices.has(index));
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
      const kept = new Set(remaining.map(({ ingredientId }) => ingredientId));
      const removed = [
        ...(planned.removedIngredientIds ?? []),
        ...planned.ingredients.map(({ ingredientId }) => ingredientId),
      ].filter((id) => !kept.has(id));
      planned = {
        ...planned,
        ingredients: remaining,
        // Står ingrediensen fortsatt på en annen linje, kan stegene nevne den.
        ...(removed.length > 0 ? { removedIngredientIds: [...new Set(removed)] } : {}),
      };
      recipeChanged = true;
      stepsInvalidated = true;
    }
  }

  // Ny linje, linjefjerning (forskjøvne posisjoner), utstyrsfjerning (stale steg-utstyr) OG steg-retting
  // (`edit_steps`) gjør de strukturerte stegene utdaterte – drop dem heller enn å re-mappe.
  const dropStructuredSteps = stepsInvalidated || equipmentChanged || stepsEdited;
  const updatedRecipe =
    recipeChanged || equipmentChanged
      ? Recipe.parse({
          ...planned,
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
    evidenceToWrite,
    subRecipeSubmissions,
    borrowNutritionRequests,
    outcomes,
  };
}
