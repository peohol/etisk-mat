// Genererer apps/web/src/data/published-recipes.generated.json fra den fil-baserte pipeline-køen
// (data/pipeline/). De PUBLISERTE oppskriftene + ingrediens-utkastene bakes inn som et bundlet
// JSON-modul, slik at web-appen kan vise dem på ALLE ruter (også dynamiske) uten å lese filsystemet i
// runtime – det fungerer ikke i Vercels serverless-funksjoner (ADR 0071-oppfølging).
//
// Kjør etter at en oppskrift er publisert: `pnpm --filter @etisk-mat/web sync:recipes` (eller
// `pnpm sync:recipes` fra repo-roten), og commit den genererte fila.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.join(webRoot, "..", "..");
const pipelineDir = path.join(repoRoot, "data", "pipeline");

function readJsonDir(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => {
      try {
        return JSON.parse(readFileSync(path.join(dir, name), "utf8"));
      } catch {
        return undefined;
      }
    })
    .filter((value) => value !== undefined);
}

// Kandidater som venter på admins vurdering (needs_review). Oppskriftene deres bakes med som
// `reviewable`, slik at admins «Godkjenn» kan vise dem i runtime uten ny deploy (ADR 0082). De er
// IKKE publisert i seg selv – web-appen viser dem kun når det finnes en godkjenning i Supabase.
// Koblingen går via oppskriftsfilas egen `candidateId` (autoritativ), ikke via filnavn/recipe.id.
const needsReviewCandidateIds = new Set();
for (const raw of readJsonDir(path.join(pipelineDir, "candidates"))) {
  if (
    raw &&
    typeof raw === "object" &&
    raw.status === "needs_review" &&
    typeof raw.id === "string"
  ) {
    needsReviewCandidateIds.add(raw.id);
  }
}

// Strukturerte steg (ADR 0104): de pipeline-genererte stegene lagres per kandidat i steps/. Koble dem
// på oppskriften via `candidateId` slik at visningen + matlagingsmodus kan vise faser + utstyr per steg.
// Nyere oppskrifter bærer `structuredSteps` direkte på drafta (equip-steget); for eldre joiner vi her.
const stepsByCandidateId = new Map();
for (const raw of readJsonDir(path.join(pipelineDir, "steps"))) {
  const candidateId = raw && typeof raw === "object" ? raw.candidateId : undefined;
  const steps = raw && typeof raw === "object" && raw.result ? raw.result.steps : undefined;
  if (typeof candidateId === "string" && Array.isArray(steps)) {
    stepsByCandidateId.set(candidateId, steps);
  }
}

const recipes = [];
const reviewable = [];
for (const raw of readJsonDir(path.join(pipelineDir, "recipes"))) {
  const recipe = raw && typeof raw === "object" ? raw.recipe : undefined;
  if (!recipe) continue;
  const candidateId = raw && typeof raw === "object" ? raw.candidateId : undefined;
  // Join inn strukturerte steg når drafta ikke alt har dem (eldre oppskrifter).
  if (
    recipe.structuredSteps === undefined &&
    typeof candidateId === "string" &&
    stepsByCandidateId.has(candidateId)
  ) {
    recipe.structuredSteps = stepsByCandidateId.get(candidateId);
  }
  if (recipe.status === "published") recipes.push(recipe);
  if (typeof candidateId === "string" && needsReviewCandidateIds.has(candidateId)) {
    reviewable.push({ candidateId, recipe });
  }
}
const ingredientDrafts = readJsonDir(path.join(pipelineDir, "ingredients"));

// Admin-innlagte bevis (enter_data, ADR 0113): én fil per ingrediens med `{ evidence: EvidenceItem[] }`.
// Bakes inn (flatet) slik at web-visningen union-er dem inn i bevis-oppslaget og re-skårer med det
// fylte hullet – ellers ville den manuelt innlagte miljø-/pris-/nærings-/velferdsdataen være usynlig i
// appen og skårene beregnet som om hullet fortsatt var der (Codex P1, #299).
const adminEvidence = readJsonDir(path.join(pipelineDir, "admin-evidence")).flatMap((raw) =>
  raw && typeof raw === "object" && Array.isArray(raw.evidence) ? raw.evidence : [],
);

const outFile = path.join(webRoot, "src", "data", "published-recipes.generated.json");
writeFileSync(
  outFile,
  `${JSON.stringify({ recipes, ingredientDrafts, reviewable, adminEvidence }, null, 2)}\n`,
  "utf8",
);
console.log(
  `Skrev ${recipes.length} publiserte oppskrifter + ${ingredientDrafts.length} ingrediens-utkast + ${reviewable.length} til vurdering + ${adminEvidence.length} admin-bevis til ${path.relative(repoRoot, outFile)}`,
);
