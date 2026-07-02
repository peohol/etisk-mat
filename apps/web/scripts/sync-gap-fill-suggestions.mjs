// Genererer apps/web/src/data/agent-gap-fill-suggestions.generated.json fra de committede
// gap-fill-forslagene i data/pipeline/agent/gap-fill/<key>/ (ADR 0147, «fyll hull»-flyten).
//
// Agent-håndtrykket (`pnpm agent gap-fill start/submit`) skriver et validert forslag (suggestion.json:
// modellens oppslagsnøkkel + den DETERMINISTISKE kandidaten) + kjøringen (run.json) + konteksten
// (context.json: ingrediensnavn/dimensjon + admins hint). Dette skriptet baker dem inn som et JSON-modul
// slik at admin-review-UI-et kan vise forslagene på alle ruter uten å lese filsystemet i runtime
// (fungerer ikke i Vercels serverless-funksjoner – samme grunn som published-recipes-bundlet).
//
// Kjør etter at en Routine har svart på et gap-fill-forslag:
//   `pnpm --filter @etisk-mat/web sync:gap-fill-suggestions` (eller `pnpm sync:gap-fill-suggestions`),
// og commit den genererte fila. Kun VALIDERTE forslag (kjøringen lyktes, oppslagsnøkkel valgt) bakes inn;
// «usikre» (lookupKey = null) og feilede kjøringer hoppes over.

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.join(webRoot, "..", "..");
const suggestionsDir = path.join(repoRoot, "data", "pipeline", "agent", "gap-fill");

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
}

/**
 * Ble forslaget FAKTISK materialisert (godkjent via `pnpm agent gap-fill approve`)? Approve skriver et
 * `approval.json` med den ekte innhentingen. Vi hopper over allerede-materialiserte forslag så de ikke
 * blir liggende i «Forslag til vurdering» etter godkjenning. VIKTIG: for næring skriver approve også et
 * `approval.json` når oppslaget traff en ANNEN korpus-ingrediens (da ble INGENTING materialisert for
 * hullets ingrediens) – da må forslaget fortsatt vises. Derfor krever vi id-treff for næring.
 */
function isMaterialized(approval) {
  const acq = approval && typeof approval === "object" ? approval.acquisition : undefined;
  if (!acq || (acq.status !== "acquired" && acq.status !== "already_present")) return false;
  if (acq.dimension === "nutrition") {
    return Boolean(acq.match && acq.match.ingredientId === approval.ingredientId);
  }
  return true; // miljø/pris nøkler på hullets ingrediens; velferd skriver aldri approval.json
}

/**
 * Var verdien ALLEREDE på plass i det committede snapshotet da submit tørrkjørte innhentingen
 * (`already_present`)? Da finnes det ikke noe hull å fylle – web leser de samme fixturene
 * (Kassalapp-pris/impact-miljø/korpus-næring) direkte, så et slikt forslag ville vist admin et falskt
 * «mangler …» og en godkjenning ville bare lagret redundante bevis (Codex P2 på #454). Samme
 * nærings-nyanse som isMaterialized: `already_present` dekker hullet kun når den matchede
 * ingrediensen ER hullets ingrediens; pris/miljø nøkler alltid på hullets ingrediens.
 */
function isAlreadyCovered(suggestion, acquisition) {
  if (!acquisition || acquisition.status !== "already_present") return false;
  if (acquisition.dimension === "nutrition") {
    return Boolean(
      acquisition.match && acquisition.match.ingredientId === suggestion.ingredientId,
    );
  }
  return true;
}

const entries = [];
if (existsSync(suggestionsDir)) {
  for (const key of readdirSync(suggestionsDir).sort()) {
    const dir = path.join(suggestionsDir, key);
    const stored = readJson(path.join(dir, "suggestion.json"));
    const run = readJson(path.join(dir, "run.json"));
    const context = readJson(path.join(dir, "context.json"));
    const approval = readJson(path.join(dir, "approval.json"));
    const suggestion = stored && typeof stored === "object" ? stored.suggestion : undefined;
    const provenanceRunId = run && typeof run.id === "string" ? run.id : undefined;
    const succeeded = run && run.status === "succeeded";
    // Allerede materialisert (godkjent) → ut av review-lista.
    if (isMaterialized(approval)) {
      continue;
    }
    // Verdien fantes allerede i det committede snapshotet ved submit → intet hull, ut av lista.
    if (suggestion && isAlreadyCovered(suggestion, stored.acquisition)) {
      continue;
    }
    // Kun et VALIDERT forslag med en valgt oppslagsnøkkel kan godkjennes – «usikker»/feilet hoppes over.
    if (
      !suggestion ||
      typeof suggestion.ingredientId !== "string" ||
      typeof suggestion.dimension !== "string" ||
      typeof suggestion.lookupKey !== "string" ||
      suggestion.lookupKey.length === 0 ||
      !provenanceRunId ||
      !succeeded
    ) {
      continue;
    }
    entries.push({
      key,
      ingredientId: suggestion.ingredientId,
      ingredientName:
        context && typeof context.ingredientName === "string"
          ? context.ingredientName
          : suggestion.ingredientId,
      dimension: suggestion.dimension,
      lookupKey: suggestion.lookupKey,
      confidence: typeof suggestion.confidence === "number" ? suggestion.confidence : 0,
      rationale: typeof suggestion.rationale === "string" ? suggestion.rationale : "",
      provenanceRunId,
      // Den DETERMINISTISKE kandidaten (kilde-match/tall) fra submit – vises for admin, aldri modell-produsert.
      acquisition: stored && typeof stored.acquisition === "object" ? stored.acquisition : undefined,
      ...(context && typeof context.category === "string" ? { category: context.category } : {}),
      ...(context && typeof context.adminComment === "string"
        ? { adminComment: context.adminComment }
        : {}),
      ...(context && typeof context.adminSourceUrl === "string"
        ? { adminSourceUrl: context.adminSourceUrl }
        : {}),
      ...(context && typeof context.adminSourceApproved === "boolean"
        ? { adminSourceApproved: context.adminSourceApproved }
        : {}),
    });
  }
}

const outFile = path.join(webRoot, "src", "data", "agent-gap-fill-suggestions.generated.json");
writeFileSync(outFile, `${JSON.stringify({ entries }, null, 2)}\n`, "utf8");
console.log(`Skrev ${entries.length} agent-gap-fill-forslag til ${path.relative(repoRoot, outFile)}`);
