import path from "node:path";
import {
  Explanation,
  PublicationDecision,
  Recipe,
  RecipeReviewDecision,
  Score,
  SkepticReview,
  SCORE_DIMENSION_LABELS_NB,
  pendingReviewCandidateIds,
  type RecipeReviewDecisionType,
  type ScoreDimension,
} from "@etisk-mat/domain";
import { Ingredient } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { servingsInfo, type ServingsInfo } from "@/lib/format-servings";
import {
  findPipelineDir,
  isSafePipelineSegment,
  loadPipelineAdminData,
  readJsonFile,
  readJsonFiles,
  type PipelineCandidateView,
} from "./pipeline-admin";

/**
 * Datalag for admin-oppskrifts-reviewkøen (ADR 0082). «Supabase som fasit, filer som innboks»:
 * kandidatene (status `needs_review`) leses fra fil-køen, mens admins beslutninger bor i Supabase.
 * Her ligger de RENE, testbare hjelperne + en fil-leser for kandidatdetaljene – selve Supabase-
 * skrivingen skjer i server-actionsene, og Supabase-innlesingen i lib-laget.
 */

/** Et sammendrag av én skår for review-visningen. */
export interface RecipeScoreSummary {
  dimension: ScoreDimension;
  label: string;
  value: number;
  confidence: number;
}

/** Alt admin trenger for å vurdere én kandidat: oppskriften, hvorfor den ble holdt tilbake, skårer. */
export interface RecipeReviewDetail {
  candidate: PipelineCandidateView;
  recipe?: ServingsInfo & {
    title: string;
    ingredientLines: string[];
    steps: string[];
    sourceUrl?: string;
    sourcePublisher?: string;
    sourceLicense?: string;
  };
  /** Konkrete grunner til at publiseringsgaten holdt kandidaten tilbake. */
  blockers: string[];
  /** Ikke-blokkerende merknader fra gaten. */
  notes: string[];
  /** Skeptiker-agentens samlede status (hvis kjørt). */
  skepticStatus?: string;
  /** Handlinger skeptikeren mener kreves før publisering. */
  requiredActions: string[];
  /** Skeptiker-funn (kritiske + ikke-kritiske), som korte beskrivelser. */
  findings: string[];
  scores: RecipeScoreSummary[];
  /** Kort forklaring i klart språk (klar tekst). */
  explanationShort?: string;
  explanationTechnical?: string;
  explanationCaveats: string[];
}

/** Henter kandidat-visningen (fra den leste pipeline-køen) for én kandidat-id. */
/** Kandidaten i fil-køen, eller `undefined` når den mangler. */
export function candidateById(
  candidateId: string,
  baseDir?: string,
): PipelineCandidateView | undefined {
  return loadPipelineAdminData(baseDir).candidates.find((c) => c.id === candidateId);
}

/**
 * Er kandidaten fortsatt til manuell vurdering (`needs_review`) i fil-køen? Server-actionen sjekker
 * dette FØR den lagrer en beslutning, slik at et utdatert (eller manipulert) skjema ikke kan skrive
 * en beslutning for en kandidat pipelinen allerede har flyttet videre – ellers ville raden blitt en
 * skjult/foreldreløs «verdikt» som et senere steg kunne konsumere som ekte.
 */
export function isCandidateAwaitingReview(candidateId: string, baseDir?: string): boolean {
  return candidateById(candidateId, baseDir)?.status === "needs_review";
}

/**
 * Bygger review-detaljene for én kandidat ved å lese oppskrift-, review-, skår- og forklaringsfilene
 * fra fil-køen. Robust: hver del er valgfri (degraderer pent om en fil mangler eller er ugyldig).
 */
export function loadRecipeReviewDetail(
  candidateId: string,
  baseDir = findPipelineDir(),
): RecipeReviewDetail | undefined {
  const candidate = candidateById(candidateId, baseDir);
  if (!candidate || !baseDir) return undefined;

  const detail: RecipeReviewDetail = {
    candidate,
    blockers: [],
    notes: [],
    requiredActions: [],
    findings: [],
    scores: [],
    explanationCaveats: [],
  };

  // Oppskriften (med kilde-ingredienslinjene, som er lesbare for mennesker). recipeId er utledet av
  // agent-output; segment-vern hindrer at en crafted id leser utenfor `recipes/` (sti-traversering).
  if (candidate.recipeId && isSafePipelineSegment(candidate.recipeId)) {
    const recipeRaw = readJsonFile(path.join(baseDir, "recipes", `${candidate.recipeId}.json`));
    if (recipeRaw && typeof recipeRaw === "object") {
      const wrapper = recipeRaw as { recipe?: unknown; sourceIngredientLines?: unknown };
      const parsed = Recipe.safeParse(wrapper.recipe);
      if (parsed.success) {
        const recipe = parsed.data;
        const ingredientLines = Array.isArray(wrapper.sourceIngredientLines)
          ? wrapper.sourceIngredientLines.filter((l): l is string => typeof l === "string")
          : [];
        detail.recipe = {
          title: recipe.title,
          ...servingsInfo(recipe),
          ingredientLines,
          steps: recipe.steps,
          ...(recipe.source.url ? { sourceUrl: recipe.source.url } : {}),
          ...(recipe.source.publisher ? { sourcePublisher: recipe.source.publisher } : {}),
          ...(recipe.source.license ? { sourceLicense: recipe.source.license } : {}),
        };
      }
    }
  }

  // Review: publiseringsgatens beslutning (blockers/notes) + skeptiker-funn.
  const reviewRaw = readJsonFile(path.join(baseDir, "reviews", `${candidateId}.json`));
  if (reviewRaw && typeof reviewRaw === "object") {
    const wrapper = reviewRaw as { decision?: unknown; skepticReview?: unknown };
    const decision = PublicationDecision.safeParse(wrapper.decision);
    if (decision.success) {
      detail.blockers = decision.data.blockers;
      detail.notes = decision.data.notes;
    }
    const skeptic = SkepticReview.safeParse(wrapper.skepticReview);
    if (skeptic.success) {
      detail.skepticStatus = skeptic.data.status;
      detail.requiredActions = skeptic.data.requiredActions;
      detail.findings = [...skeptic.data.criticalFindings, ...skeptic.data.noncriticalFindings].map(
        (f) => f.detail,
      );
    }
  }

  // Skårer: ett sammendrag per dimensjon (verdi + confidence).
  const scoresRaw = readJsonFile(path.join(baseDir, "scores", `${candidateId}.json`));
  if (scoresRaw && typeof scoresRaw === "object") {
    const wrapper = scoresRaw as { scores?: unknown };
    const list = Array.isArray(wrapper.scores) ? wrapper.scores : [];
    for (const raw of list) {
      const parsed = Score.safeParse(raw);
      if (parsed.success) {
        detail.scores.push({
          dimension: parsed.data.dimension,
          label: SCORE_DIMENSION_LABELS_NB[parsed.data.dimension],
          value: parsed.data.value,
          confidence: parsed.data.confidence,
        });
      }
    }
  }

  // Forklaring: kort (klart språk) + teknisk + forbehold.
  const explanationRaw = readJsonFile(path.join(baseDir, "explanations", `${candidateId}.json`));
  if (explanationRaw && typeof explanationRaw === "object") {
    const wrapper = explanationRaw as { explanation?: unknown };
    const parsed = Explanation.safeParse(wrapper.explanation);
    if (parsed.success) {
      detail.explanationShort = parsed.data.shortText;
      detail.explanationTechnical = parsed.data.technicalText;
      detail.explanationCaveats = parsed.data.caveats;
    }
  }

  return detail;
}

/**
 * Leser den FULLE, validerte `Recipe` for en kandidat fra fil-køen (`recipes/<recipeId>.json`). Til
 * forskjell fra {@link loadRecipeReviewDetail} (som kun beholder visningsfelt) gir dette hele
 * domeneobjektet, som effekt-forhåndsvisningen (ADR 0149) trenger for å kjøre `planReviewResolutions`
 * + re-skåring. `undefined` når kandidaten/fila mangler eller er ugyldig.
 */
export function loadCandidateRecipe(
  candidateId: string,
  baseDir = findPipelineDir(),
): Recipe | undefined {
  const candidate = candidateById(candidateId, baseDir);
  if (!candidate || !baseDir || !candidate.recipeId) return undefined;
  if (!isSafePipelineSegment(candidate.recipeId)) return undefined;
  const recipeRaw = readJsonFile(path.join(baseDir, "recipes", `${candidate.recipeId}.json`));
  if (!recipeRaw || typeof recipeRaw !== "object") return undefined;
  const parsed = Recipe.safeParse((recipeRaw as { recipe?: unknown }).recipe);
  return parsed.success ? parsed.data : undefined;
}

/**
 * Kildens egne ingredienslinjer slik uthentingen leste dem (work/<id>/extract.json), før standardisering.
 * `undefined` når fila mangler eller ikke har en gyldig linjeliste.
 */
export function loadCandidateSourceIngredientLines(
  candidateId: string,
  baseDir = findPipelineDir(),
): string[] | undefined {
  return loadExtractedTexts(candidateId, "ingredientLines", baseDir);
}

/** Kildens egne trinn, ordrett slik uthentingen leste dem. `undefined` når de ikke kan leses. */
export function loadCandidateSourceSteps(
  candidateId: string,
  baseDir = findPipelineDir(),
): string[] | undefined {
  return loadExtractedTexts(candidateId, "steps", baseDir);
}

function loadExtractedTexts(
  candidateId: string,
  field: "ingredientLines" | "steps",
  baseDir: string | undefined,
): string[] | undefined {
  if (!baseDir || !isSafePipelineSegment(candidateId) || candidateId.startsWith(".")) {
    return undefined;
  }
  const raw = readJsonFile(path.join(baseDir, "work", candidateId, "extract.json"));
  const lines = (raw as Partial<Record<typeof field, unknown>> | undefined)?.[field];
  return Array.isArray(lines) && lines.every((line) => typeof line === "string")
    ? (lines as string[])
    : undefined;
}

/**
 * Navn-oppslag for review-problemene: `linePosition` → ingrediensnavn og `ingredientId` → navn.
 * Lar review-flaten skrive «Fetaost mangler dyrevelferdsdata» i stedet for «… (linje 2)» / «Ingrediensen
 * på linje 2 …» (repo-eier-tilbakemelding). Navnene hentes fra kandidatens egne ingrediens-utkast på disk
 * (autoritativt for akkurat denne oppskriften) unionert med Matvaretabellen-korpuset. Best-effort:
 * ukjente id-er utelates, og visningen faller da tilbake til linjenummeret.
 */
export interface CandidateIngredientNames {
  byLinePosition: Map<number, string>;
  byIngredientId: Map<string, string>;
}

/** Bygger navn-oppslaget for en kandidat (ren I/O mot fil-køen + korpuset). Tomt ved manglende data. */
export function loadCandidateIngredientNames(
  candidateId: string,
  baseDir = findPipelineDir(),
): CandidateIngredientNames {
  const empty: CandidateIngredientNames = {
    byLinePosition: new Map(),
    byIngredientId: new Map(),
  };
  if (!baseDir) return empty;

  // id → kanonisk navn: Matvaretabellen-korpuset + kandidatens egne utkast (utkast vinner ved kollisjon).
  const nameById = new Map<string, string>();
  for (const ingredient of matvaretabellenImport.ingredients) {
    nameById.set(ingredient.id, ingredient.canonicalName);
  }
  for (const { value } of readJsonFiles(path.join(baseDir, "ingredients"))) {
    const parsed = Ingredient.safeParse(value);
    if (parsed.success) nameById.set(parsed.data.id, parsed.data.canonicalName);
  }

  const recipe = loadCandidateRecipe(candidateId, baseDir);
  const byLinePosition = new Map<number, string>();
  if (recipe) {
    recipe.ingredients.forEach((line, linePosition) => {
      const name = nameById.get(line.ingredientId);
      if (name) byLinePosition.set(linePosition, name);
    });
  }
  return { byLinePosition, byIngredientId: nameById };
}

/** En kandidat i reviewkøen, eventuelt med admins beslutning. */
export interface RecipeReviewQueueItem {
  candidate: PipelineCandidateView;
  decision?: RecipeReviewDecision;
}

/**
 * Deler `needs_review`-kandidatene i «venter på review» og «vurdert» basert på beslutningene fra
 * Supabase – ren funksjon. Kandidater med en beslutning regnes som vurdert.
 */
export function splitRecipeReviewQueue(
  candidates: readonly PipelineCandidateView[],
  decisions: readonly RecipeReviewDecision[],
): { pending: RecipeReviewQueueItem[]; decided: RecipeReviewQueueItem[] } {
  const byCandidate = new Map(decisions.map((decision) => [decision.candidateId, decision]));
  const pending: RecipeReviewQueueItem[] = [];
  const decided: RecipeReviewQueueItem[] = [];
  for (const candidate of candidates) {
    const decision = byCandidate.get(candidate.id);
    if (decision) decided.push({ candidate, decision });
    else pending.push({ candidate });
  }
  return { pending, decided };
}

export interface RecipeReviewDecisionInput {
  candidateId: string;
  decision: RecipeReviewDecisionType;
  notes?: string;
}

/**
 * Bygger og VALIDERER en `RecipeReviewDecision` fra admin-input. Tomme strenger (skjema-felt som ikke
 * ble fylt ut) tolkes som «ikke oppgitt». Kaster (ZodError) ved ugyldig input.
 */
export function buildRecipeReviewDecision(
  input: RecipeReviewDecisionInput,
  opts: { id: string; now: string; reviewedBy?: string },
): RecipeReviewDecision {
  const notes = input.notes?.trim() || undefined;
  const reviewedBy = opts.reviewedBy?.trim() || undefined;
  return RecipeReviewDecision.parse({
    id: opts.id,
    candidateId: input.candidateId,
    decision: input.decision,
    ...(notes ? { notes } : {}),
    ...(reviewedBy ? { reviewedBy } : {}),
    createdAt: opts.now,
    updatedAt: opts.now,
  });
}

export { pendingReviewCandidateIds };
