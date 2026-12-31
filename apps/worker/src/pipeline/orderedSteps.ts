import { existsSync } from "node:fs";
import { rename } from "node:fs/promises";
import {
  canRescoreCandidate,
  stepsOrderId,
  type ProvenanceRun,
  type RecipeCandidate,
} from "@etisk-mat/domain";
import {
  clearDownstreamResponses,
  explanationArtifactExists,
  listCandidates,
  listImportedRecipes,
  loadRun,
  saveRecipeAndWorkCopy,
  scoresArtifactExists,
  usedStepDraftPath,
} from "./fileStores";
import { writeEquipPrompt } from "./pipelineCli";
import { readStepDraft, stepDraftPath } from "./stepDrafts";
import { advanceCandidate, recipeWorkflowSignals, type PipelineStores } from "./steps";

/**
 * Bestillinger av nye steg uten ny skåring (ADR 20261229-st09). Oppskriften går tilbake til rett før stegene lages, med
 * skårene og forklaringen den har, og gjennom den samme kontrollen og publiseringsgaten etterpå. Ligger det et ferdig
 * utkast til fremgangsmåten, brukes teksten der ordrett.
 */

/** Statuser der stegene uansett lages senere i kjøringen. Da legges bare utkastet inn. */
const BEFORE_STEPS: ReadonlySet<string> = new Set(["evidence_gathered", "scored", "explained"]);

/** Den siste gangen stegene ble skrevet for kandidaten. */
async function latestStepRun(
  baseDir: string,
  { provenanceRunIds }: RecipeCandidate,
): Promise<ProvenanceRun | undefined> {
  for (const runId of [...provenanceRunIds].reverse()) {
    const run = await loadRun(baseDir, runId);
    if (run?.runType === "guided_step_generation" && run.status === "succeeded") return run;
  }
  return undefined;
}

/**
 * Skal stegene lages på nytt for kandidaten? Kommandoen kan gjentas: et utkast flyttes når det er brukt, og ellers er
 * bestillingen utført når stegene er skrevet etter den. Statusen sier ikke det, for en godkjenning kan ha publisert
 * oppskriften tidligere i den samme kjøringen.
 */
async function isWaiting(
  baseDir: string,
  candidate: RecipeCandidate,
  orderedAt: ReadonlyMap<string, number>,
): Promise<boolean> {
  const { id, recipeId, status } = candidate;
  const requestedAt = orderedAt.get(stepsOrderId(id));
  if (requestedAt === undefined || recipeId === undefined) return false;
  const hasDraft = existsSync(stepDraftPath(baseDir, recipeId));
  if (!canRescoreCandidate(status)) return hasDraft && BEFORE_STEPS.has(status);
  if (hasDraft) return true;
  const writtenAt = (await latestStepRun(baseDir, candidate))?.startedAt;
  return writtenAt === undefined || Date.parse(writtenAt) < requestedAt;
}

/** Legger inn utkastet og setter oppskriften tilbake til stegene. Gir hva som er i veien, hvis noe er det. */
async function rewriteSteps(
  baseDir: string,
  candidate: RecipeCandidate & { recipeId: string },
  stores: PipelineStores,
  dryRun: boolean,
): Promise<string[]> {
  const { id, recipeId, status } = candidate;
  const isFinished = canRescoreCandidate(status);
  if (
    isFinished &&
    !(scoresArtifactExists(baseDir, id) && explanationArtifactExists(baseDir, id))
  ) {
    return ["Skårene eller forklaringen mangler, så oppskriften må skåres på nytt."];
  }
  const draftPath = stepDraftPath(baseDir, recipeId);
  const hasDraft = existsSync(draftPath);
  const read = hasDraft
    ? await readStepDraft(baseDir, recipeId, stores)
    : (await listImportedRecipes(baseDir)).find((entry) => entry.recipe.id === recipeId);
  if (!read) return ["Oppskriften finnes ikke i data/pipeline/recipes/."];
  if ("problems" in read) return read.problems;
  if (dryRun) return [];

  await saveRecipeAndWorkCopy(baseDir, id, read.recipe);
  if (hasDraft) await rename(draftPath, usedStepDraftPath(baseDir, id));
  if (isFinished) {
    await clearDownstreamResponses(baseDir, id, ["equip", "review"]);
    await advanceCandidate(
      candidate,
      "explained",
      status === "published" ? { keepsCatalogPlacement: true } : {},
      stores,
    );
  }
  await writeEquipPrompt(baseDir, id, read.recipe, stores);
  return [];
}

/** Fra denne versjonen skriver agenten stegene slik ADR 20261229-st09 sier. */
const FIRST_PRACTICAL_VERSION = [0, 11];

const isOlder = (version: string, [major = 0, minor = 0]: readonly number[]) => {
  const [a = 0, b = 0] = version.split(".").map(Number);
  return a < major || (a === major && b < minor);
};

/** Ferdige oppskrifter og oppskrifter til vurdering der stegene er skrevet etter de gamle reglene. */
export async function listOutdatedSteps(baseDir: string): Promise<string[]> {
  const outdated: string[] = [];
  for (const candidate of await listCandidates(baseDir)) {
    const { id, recipeId, status } = candidate;
    if (recipeId === undefined || !canRescoreCandidate(status)) continue;
    const version = (await latestStepRun(baseDir, candidate))?.promptVersion?.version ?? "0";
    if (!isOlder(version, FIRST_PRACTICAL_VERSION)) continue;
    const draft = existsSync(stepDraftPath(baseDir, recipeId)) ? ", har utkast" : "";
    outdated.push(`${id}  ${recipeId} (${status}${draft})`);
  }
  return outdated;
}

/** Oppskriftene der stegene har merker for arbeidsflyten (ADR 20261231-h4rj). Merkene er tips, ikke feil. */
export async function listWorkflowSignals(
  baseDir: string,
  stores: Pick<PipelineStores, "ingredients">,
): Promise<string[]> {
  const listed = await Promise.all(
    (await listImportedRecipes(baseDir)).map(async ({ recipe }) => {
      const signals = await recipeWorkflowSignals(recipe, stores);
      return signals.length > 0 ? [recipe.id, ...signals.map((signal) => `  - ${signal}`)] : [];
    }),
  );
  return listed.flat();
}

/** Behandler bestillingene og gir linjene som skal vises. Tom når ingenting venter. */
export async function rewriteOrderedSteps(
  baseDir: string,
  candidates: readonly RecipeCandidate[],
  orderedAt: ReadonlyMap<string, number>,
  stores: PipelineStores,
  dryRun: boolean,
): Promise<string[]> {
  const moved: string[] = [];
  const stuck: string[] = [];
  for (const candidate of candidates) {
    const { id, recipeId } = candidate;
    if (recipeId === undefined || !(await isWaiting(baseDir, candidate, orderedAt))) continue;
    const problems = await rewriteSteps(baseDir, { ...candidate, recipeId }, stores, dryRun);
    if (problems.length === 0) moved.push(`  - ${recipeId} (${id})`);
    else stuck.push(`  - ${recipeId} (${id}): ${problems.join(" ")}`);
  }
  return [
    ...(moved.length > 0
      ? [
          `${dryRun ? "Ville skrevet" : "Skriver"} bare stegene på nytt (→ explained): ${moved.length}`,
          ...moved,
          ...(dryRun ? [] : ["  Neste: utstyr → review. Skårene og forklaringen er uendret."]),
        ]
      : []),
    ...(stuck.length > 0 ? [`Kan ikke skrive stegene på nytt: ${stuck.length}`, ...stuck] : []),
  ];
}
