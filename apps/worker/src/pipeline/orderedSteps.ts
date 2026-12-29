import { existsSync } from "node:fs";
import { rename } from "node:fs/promises";
import { canRescoreCandidate, stepsOrderId, type RecipeCandidate } from "@etisk-mat/domain";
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
import { advanceCandidate, type PipelineStores } from "./steps";

/**
 * Bestillinger av nye steg uten ny skåring (ADR 20261229-st09). Oppskriften går tilbake til rett før stegene lages, med
 * skårene og forklaringen den har, og gjennom den samme kontrollen og publiseringsgaten etterpå. Ligger det et ferdig
 * utkast til fremgangsmåten, brukes teksten der ordrett.
 */

/** Statuser der stegene uansett lages senere i kjøringen. Da legges bare utkastet inn. */
const BEFORE_STEPS: ReadonlySet<string> = new Set(["evidence_gathered", "scored", "explained"]);

/** Skal stegene lages på nytt for kandidaten? Et utkast flyttes når det er brukt, så kommandoen kan gjentas. */
function isWaiting(
  baseDir: string,
  { id, recipeId, status, statusChangedAt }: RecipeCandidate,
  orderedAt: ReadonlyMap<string, number>,
): boolean {
  const requestedAt = orderedAt.get(stepsOrderId(id));
  if (requestedAt === undefined || recipeId === undefined) return false;
  const hasDraft = existsSync(stepDraftPath(baseDir, recipeId));
  return canRescoreCandidate(status)
    ? hasDraft || Date.parse(statusChangedAt) < requestedAt
    : hasDraft && BEFORE_STEPS.has(status);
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
  for (const { id, recipeId, status, provenanceRunIds } of await listCandidates(baseDir)) {
    if (recipeId === undefined || !canRescoreCandidate(status)) continue;
    let version = "0";
    for (const runId of provenanceRunIds) {
      const prompt = (await loadRun(baseDir, runId))?.promptVersion;
      if (prompt?.promptKey === "guided-step-generation") version = prompt.version;
    }
    if (!isOlder(version, FIRST_PRACTICAL_VERSION)) continue;
    const draft = existsSync(stepDraftPath(baseDir, recipeId)) ? ", har utkast" : "";
    outdated.push(`${id}  ${recipeId} (${status}${draft})`);
  }
  return outdated;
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
    if (recipeId === undefined || !isWaiting(baseDir, candidate, orderedAt)) continue;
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
