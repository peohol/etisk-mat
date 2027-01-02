// Genererer apps/web/src/data/pipeline-reference.generated.json fra den fil-baserte pipeline-køen
// (data/pipeline/). Dette er den PROD-TRYGGE, SYNKRONE referansedataen som web-appen leser ved
// modul-init – og som BEVISST IKKE inneholder oppskrifter (de leses live fra Supabase, ADR 0141/0142,
// med en Node-only filsystem-fallback i dev/CI/tester, ADR 0143):
//
//   - ingredientDrafts:   pipeline-kanoniserte ingrediens-utkast uten Matvaretabellen-motpart
//                         (limesaft, kajennepepper, kjernemelk, pico de gallo, vaniljeekstrakt).
//   - adminEvidence:      admin-innlagte bevis (enter_data, ADR 0113), flatet.
//   - reviewable:         needs_review-kandidater admin kan godkjenne i appen (ADR 0082).
//   - recipeIngredientIds: de DISTINKTE ingrediens-id-ene som brukes i de publiserte oppskriftene –
//                         ingrediens-katalogens (søk/handleliste/«hva kan jeg lage») prod-trygge kilde,
//                         uten å dra med selve oppskriftene.
//   - pendingIngredientIds: ingrediens-id-ene i oppskrifter på vei gjennom pipelinen (til vurdering eller
//                         holdt tilbake av manglende ingrediensdata) og i tilpasningene som skal legges inn, så
//                         hullene deres kan fylles nå.
//   - recipeCategories:   måltid, serveringsrolle og rettstype per oppskrift (#825). Databasen har dem ikke;
//                         web legger dem på oppskriftene den leser derfra.
//   - recipePortions:     kildens ord om porsjonene og vurderingen av dem, på samme måte (ADR 20270101-h4x4).
//   - recipeStepFlows:    rekkefølgen i stegene, med teksten den gjelder (ADR 20270101-6wx4).
//   - recipeAdaptations:  hva som er tilpasset fra kilden, og hvorfor (ADR 20270102-vftf).
//   - replacedRecipes:    adressen til oppskriften en ny erstatter, per id på den nye (ADR 20270102-vftf).
//   - withdrawnRecipes:   adressen til oppskriftene som er tatt ut av bruk, så de skjules (ADR 20270102-vftf).
//
// Kjør etter at en oppskrift/ingrediens er publisert (eller en ny ingrediens tas i bruk):
// `pnpm --filter @etisk-mat/web sync:reference` (eller `pnpm sync:reference` fra repo-roten), og commit
// den genererte fila. Selve oppskriftene trenger IKKE et eget sync-steg lenger – web leser dem live.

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

// Kandidater som venter på admins vurdering (needs_review). Koblingen går via oppskriftsfilas egen
// `candidateId` (autoritativ), ikke via filnavn/recipe.id. Oppskriftene deres bakes med som `reviewable`,
// slik at admins «Godkjenn» kan vise dem i runtime uten ny deploy (ADR 0082).
const statusByCandidateId = new Map();
// Når arbeidet med dagens versjon begynte. En godkjenning fra før det gjelder ikke den (#786, #794).
const versionStartsByCandidateId = new Map();
for (const raw of readJsonDir(path.join(pipelineDir, "candidates"))) {
  if (raw && typeof raw === "object" && typeof raw.id === "string") {
    statusByCandidateId.set(raw.id, raw.status);
    const { sourceRefetchedAt, reworkStartedAt } = raw;
    versionStartsByCandidateId.set(raw.id, { sourceRefetchedAt, reworkStartedAt });
  }
}
// Oppskrifter som trenger data for ingrediensene sine før de kan publiseres.
const PENDING_STATUSES = new Set(["needs_review", "blocked_on_ingredients"]);

// Strukturerte steg (ADR 0104): join inn på reviewable-oppskriftene slik visningen forventer.
const stepsByCandidateId = new Map();
for (const raw of readJsonDir(path.join(pipelineDir, "steps"))) {
  const candidateId = raw && typeof raw === "object" ? raw.candidateId : undefined;
  const steps = raw && typeof raw === "object" && raw.result ? raw.result.steps : undefined;
  if (typeof candidateId === "string" && Array.isArray(steps)) {
    stepsByCandidateId.set(candidateId, steps);
  }
}

const ingredientIdsOf = (recipe) =>
  (Array.isArray(recipe.ingredients) ? recipe.ingredients : []).flatMap((line) =>
    line && typeof line.ingredientId === "string" ? [line.ingredientId] : [],
  );
const recipeIngredientIds = new Set();
const pendingIngredientIds = new Set();
const reviewable = [];
const recipeCategories = {};
const recipePortions = {};
const recipeStepFlows = {};
const recipeAdaptations = {};
const slugs = {};
const withdrawnRecipes = {};

/** Samme form som `flowSheetOf` i packages/domain, som en test sammenligner med. */
function stepFlowSheet(steps) {
  const ordered = steps
    .filter(({ kind }) => !kind.startsWith("gather_"))
    .sort((a, b) => a.order - b.order);
  if (ordered.length === 0 || ordered.some(({ flow }) => !flow)) return undefined;
  const ids = ordered.map(({ id }) => id);
  return ordered.map(({ text, dependsOn = [], flow }) => ({
    text,
    after: dependsOn.map((id) => ids.indexOf(id) + 1),
    ...flow,
  }));
}
for (const raw of readJsonDir(path.join(pipelineDir, "recipes"))) {
  const recipe = raw && typeof raw === "object" ? raw.recipe : undefined;
  if (!recipe) continue;
  if (statusByCandidateId.get(raw.candidateId) === "rejected") {
    withdrawnRecipes[recipe.id] = recipe.slug;
    continue;
  }
  if (recipe.categories) recipeCategories[recipe.id] = recipe.categories;
  if (recipe.portions) recipePortions[recipe.id] = recipe.portions;
  slugs[recipe.id] = recipe.slug;
  if (recipe.adaptation) recipeAdaptations[recipe.id] = recipe.adaptation;
  const sheet = stepFlowSheet(recipe.structuredSteps ?? []);
  if (sheet) recipeStepFlows[recipe.id] = sheet;
  const candidateId = raw && typeof raw === "object" ? raw.candidateId : undefined;
  const candidateStatus = statusByCandidateId.get(candidateId);
  if (recipe.status === "published") {
    for (const id of ingredientIdsOf(recipe)) recipeIngredientIds.add(id);
  }
  if (PENDING_STATUSES.has(candidateStatus)) {
    for (const id of ingredientIdsOf(recipe)) pendingIngredientIds.add(id);
  }
  if (candidateStatus === "needs_review") {
    if (recipe.structuredSteps === undefined && stepsByCandidateId.has(candidateId)) {
      recipe.structuredSteps = stepsByCandidateId.get(candidateId);
    }
    // Tidspunkter som ikke er satt, utelates av JSON.
    reviewable.push({ candidateId, ...versionStartsByCandidateId.get(candidateId), recipe });
  }
}

// Samme utvalg som `loadPipelineCorpus`.
const adaptations = readJsonDir(path.join(pipelineDir, "adaptations"));
for (const { changes = [], newIngredients = [] } of adaptations) {
  for (const { lines = [] } of changes)
    for (const { ingredientId } of lines) pendingIngredientIds.add(ingredientId);
  for (const { id } of newIngredients) pendingIngredientIds.add(id);
}

const replacedRecipes = {};
for (const [id, { replaces }] of Object.entries(recipeAdaptations)) {
  if (slugs[replaces]) replacedRecipes[id] = slugs[replaces];
}

const ingredientDrafts = readJsonDir(path.join(pipelineDir, "ingredients"));

// Admin-innlagte bevis (enter_data, ADR 0113): én fil per ingrediens med `{ evidence: EvidenceItem[] }`.
const adminEvidence = readJsonDir(path.join(pipelineDir, "admin-evidence")).flatMap((raw) =>
  raw && typeof raw === "object" && Array.isArray(raw.evidence) ? raw.evidence : [],
);

const outFile = path.join(webRoot, "src", "data", "pipeline-reference.generated.json");
writeFileSync(
  outFile,
  `${JSON.stringify(
    {
      ingredientDrafts,
      adminEvidence,
      reviewable,
      recipeIngredientIds: [...recipeIngredientIds].sort(),
      pendingIngredientIds: [...pendingIngredientIds].sort(),
      recipeCategories,
      recipePortions,
      recipeStepFlows,
      recipeAdaptations,
      replacedRecipes,
      withdrawnRecipes,
    },
    null,
    2,
  )}\n`,
  "utf8",
);
console.log(
  `Skrev ${ingredientDrafts.length} ingrediens-utkast + ${adminEvidence.length} admin-bevis + ` +
    `${reviewable.length} til vurdering + ${recipeIngredientIds.size} distinkte oppskrifts-ingrediens-id-er + ` +
    `kategorier for ${Object.keys(recipeCategories).length} oppskrifter + ` +
    `porsjoner for ${Object.keys(recipePortions).length} + ` +
    `rekkefølge for ${Object.keys(recipeStepFlows).length} ` +
    `til ${path.relative(repoRoot, outFile)}`,
);
