import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { handleCrawl, type CrawlCliOptions } from "./crawlCli";
import { handleStart, handleSubmit, type CliResult, type SubmitStep } from "./pipelineCli";
import { handleAcquireGaps, type AcquireGapsOptions } from "./acquireGapsCli";
import { hasSupabaseEnv } from "./dbOverlay";
import { listCandidates, loadCandidate } from "./fileStores";
import { handleResumeHeldBack } from "./resumeHeldBackCli";

/**
 * Orkestratoren (`pnpm pipeline run`, ADR 0086): én kommando som driver hele import-/vurderings-
 * løypa så langt det går autonomt.
 *
 *  1. (valgfritt) crawler Wikibooks Cookbook → fyller innboksen.
 *  2. `start`-er hvert innboks-element (forfilter + ekstraksjons-prompt).
 *  3. slipper tilbakeholdte oppskrifter videre når dataene de manglet er på plass (`resume-held-back`).
 *  4. avanserer hver kandidat: DETERMINISTISKE steg (acquire-gaps, bevis, skåring) kjøres direkte;
 *     KI-steg kjøres via en injisert `respond`-funksjon (modellklient). Uten `respond` stopper den
 *     ved hvert KI-steg og rapporterer nøyaktig hvilke prompt-filer som venter på svar – da tar en
 *     Claude Code Routine over (fil-håndtrykket, ADR 0053). Med `respond` (f.eks. den sovende
 *     Anthropic-adapteren når API-nøkkel finnes, ADR 0050) går løypa helt til published/needs_review.
 *
 * Determinismen, låsene, statusmaskinen og provenance er nøyaktig som ved manuell `submit` – dette
 * laget orkestrerer bare rekkefølgen.
 *
 * Levedyktighets-gaten (ADR 0093, reviderer ADR 0089): bevissteget kan HOLDE TILBAKE en kandidat
 * (canonicalized → blocked_on_ingredients) når retten er for tynn til å gi noen skår. Tilbakeholdt er
 * et stopp for orkestratoren (ingen `STEP_BY_STATUS`-oppføring ⇒ løkka avanserer den ikke videre); den
 * rapporteres tydelig i oppsummeringen og venter på data fra agentkøen.
 */

type CliIo = Parameters<typeof handleStart>[2];

/** Leverer modell-svaret (KUN JSON) for et KI-steg, gitt prompt-teksten. */
export type ModelResponder = (
  step: SubmitStep,
  promptText: string,
  candidateId: string,
) => Promise<string> | string;

export interface OrchestrateOptions {
  /** Kjør crawleren først (fyll innboksen). */
  crawl?: boolean;
  /** Crawl-grense (antall oppskrifter). */
  limit?: number;
  /** Kjør acquire-gaps før kanonisering (krever nettverk). Default true. */
  acquireGaps?: boolean;
  /** Dry-run for crawl-steget (henter ikke, advanserer ikke). */
  dryRun?: boolean;
  /** KI-svargiver. Utelatt ⇒ stopp ved KI-steg og rapportér handoff. */
  respond?: ModelResponder;
  io?: CliIo;
  crawlOptions?: Pick<CrawlCliOptions, "fetchImpl" | "sleepImpl" | "seeds" | "sourceRecordId">;
  acquireGapsOptions?: AcquireGapsOptions;
  /** Sikkerhetstak på antall avanseringsrunder. Default 200. */
  maxPasses?: number;
}

const STEP_BY_STATUS: Record<string, SubmitStep | undefined> = {
  prefiltered: "extract",
  extracted: "standardize",
  parsed: "dedup",
  deduped: "canonicalize",
  canonicalized: "evidence",
  evidence_gathered: "score",
  scored: "explain",
  explained: "equip",
  equipped: "review",
};

const KI_STEPS: ReadonlySet<SubmitStep> = new Set<SubmitStep>([
  "extract",
  "standardize",
  "dedup",
  "canonicalize",
  "explain",
  "equip",
  "review",
]);

function workPath(baseDir: string, candidateId: string, file: string): string {
  return path.join(baseDir, "work", candidateId, file);
}

interface AdvanceOutcome {
  advanced: boolean;
  awaiting?: SubmitStep;
  note?: string;
}

/** Avanserer én kandidat ett steg. */
async function advanceCandidate(
  candidateId: string,
  status: string,
  baseDir: string,
  options: OrchestrateOptions,
  acquireAttempted: Set<string>,
): Promise<AdvanceOutcome> {
  const step = STEP_BY_STATUS[status];
  if (step === undefined) return { advanced: false };

  // På `deduped`: kjør acquire-gaps ÉN gang (deterministisk, ADR 0076) før kanonisering.
  const acquireGaps = options.acquireGaps ?? true;
  if (status === "deduped" && acquireGaps && !acquireAttempted.has(candidateId)) {
    acquireAttempted.add(candidateId);
    try {
      const r = await handleAcquireGaps(candidateId, baseDir, options.acquireGapsOptions ?? {});
      return { advanced: true, note: `acquire-gaps: ${r.ok ? "ok" : "hoppet over"}` };
    } catch (error) {
      // Nettverksfeil (ingen egress e.l.) skal ikke stoppe løypa – kanonisering kan håndtere nye
      // ingredienser via create_new. Marker som forsøkt og gå videre til kanonisering.
      return {
        advanced: true,
        note: `acquire-gaps feilet (${error instanceof Error ? error.message : String(error)}); fortsetter til kanonisering`,
      };
    }
  }

  if (!KI_STEPS.has(step)) {
    // Deterministisk steg (bevis/skåring): ingen svar-fil.
    const r = await handleSubmit(candidateId, step, baseDir, options.io);
    return r.ok ? { advanced: true } : { advanced: false, note: firstLine(r.message) };
  }

  // KI-steg: trenger en svargiver.
  if (!options.respond) return { advanced: false, awaiting: step };

  // Bounded retry: prompt-en kan regenereres (ferskhetssjekk på dedup/canonicalize) – les den på
  // nytt og svar igjen. Valideringsfeil (ekte stopp) gir opp etter få forsøk.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const promptText = await readFile(
      workPath(baseDir, candidateId, `${step}.prompt.md`),
      "utf8",
    ).catch(() => "");
    const responseText = await options.respond(step, promptText, candidateId);
    await writeFile(
      workPath(baseDir, candidateId, `${step}.response.json`),
      responseText.endsWith("\n") ? responseText : `${responseText}\n`,
      "utf8",
    );
    const r = await handleSubmit(candidateId, step, baseDir, options.io);
    if (r.ok) return { advanced: true };
    // Regenerert prompt / manglende svar-fil ⇒ prøv igjen; ellers er det en valideringsstopp.
    if (!/endret seg|Svar-filen mangler/.test(r.message)) {
      return { advanced: false, note: firstLine(r.message) };
    }
  }
  return {
    advanced: false,
    note: `ga opp på «${step}» etter 3 forsøk (vedvarende valideringsfeil).`,
  };
}

function firstLine(message: string): string {
  return message.split("\n")[0] ?? message;
}

export async function handleOrchestrate(
  baseDir: string,
  options: OrchestrateOptions = {},
): Promise<CliResult> {
  const log: string[] = [];

  // 1) Crawl (valgfritt).
  if (options.crawl) {
    const crawl = await handleCrawl(baseDir, {
      limit: options.limit,
      dryRun: options.dryRun,
      ...options.crawlOptions,
    });
    log.push(crawl.message);
    if (!crawl.ok) return { ok: false, message: log.join("\n\n") };
  }

  const inboxDir = path.join(baseDir, "inbox");
  const inboxFiles = (await readdir(inboxDir).catch(() => [] as string[]))
    .filter((f) => f.endsWith(".json"))
    .sort();

  // Dry-run: forhåndsvisning UTEN å mutere noe (starter ikke kandidater, fjerner ikke innboks-
  // filer, rører ikke work-/candidate-artefakter). Gjelder ALLE dry-run-kjøringer, ikke bare
  // --crawl (Codex P2, PR #203): `run --dry-run` skal kunne forhåndsvise eksisterende innboks-arbeid.
  if (options.dryRun) {
    const candidates = await listCandidates(baseDir);
    const candLines = candidates.map(
      (c) =>
        `  - ${c.id} | ${c.status}${STEP_BY_STATUS[c.status] ? ` → neste: ${STEP_BY_STATUS[c.status]}` : " (ingen auto-steg)"}`,
    );
    log.push(
      "DRY-RUN (ingen mutasjon: starter ikke kandidater, rører ikke innboks/work/candidates).",
      inboxFiles.length
        ? `Ville startet ${inboxFiles.length} innboks-element(er):\n${inboxFiles.map((f) => `  - ${f}`).join("\n")}`
        : "Innboksen er tom.",
      candidates.length
        ? `Eksisterende kandidater:\n${candLines.join("\n")}`
        : "Ingen eksisterende kandidater.",
    );
    return { ok: true, message: log.join("\n\n") };
  }

  // 2) Start hvert innboks-element.
  for (const file of inboxFiles) {
    const started = await handleStart(file, baseDir, options.io);
    log.push(`start ${file}: ${firstLine(started.message)}`);
  }

  // 3) Slipp tilbakeholdte oppskrifter videre når agentene har fylt det de manglet (i databasen).
  if (hasSupabaseEnv()) log.push((await handleResumeHeldBack(baseDir)).message);

  // 4) Avanser hver kandidat så langt det går.
  const acquireAttempted = new Set<string>();
  const blocked = new Set<string>();
  const awaiting = new Map<string, SubmitStep>();
  const notes: string[] = [];
  const maxPasses = options.maxPasses ?? 200;

  for (let pass = 0; pass < maxPasses; pass += 1) {
    const candidates = await listCandidates(baseDir);
    const active = candidates.filter(
      (c) => !blocked.has(c.id) && STEP_BY_STATUS[c.status] !== undefined,
    );
    if (active.length === 0) break;
    let progressed = false;
    for (const c of active) {
      const fresh = await loadCandidate(baseDir, c.id);
      if (STEP_BY_STATUS[fresh.status] === undefined) {
        blocked.add(c.id);
        continue;
      }
      const outcome = await advanceCandidate(
        c.id,
        fresh.status,
        baseDir,
        options,
        acquireAttempted,
      );
      if (outcome.advanced) {
        progressed = true;
      } else {
        blocked.add(c.id);
        if (outcome.awaiting) awaiting.set(c.id, outcome.awaiting);
        if (outcome.note) notes.push(`${c.id}: ${outcome.note}`);
      }
    }
    if (!progressed) break;
  }

  // 5) Oppsummering.
  const finalCandidates = await listCandidates(baseDir);
  const byStatus = new Map<string, number>();
  for (const c of finalCandidates) byStatus.set(c.status, (byStatus.get(c.status) ?? 0) + 1);
  const statusLine = [...byStatus.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([status, n]) => `${status}: ${n}`)
    .join(", ");

  const awaitingLines = [...awaiting.entries()].map(
    ([id, step]) =>
      `  - ${id}: venter på KI-svar for «${step}» (les work/${id}/${step}.prompt.md → skriv work/${id}/${step}.response.json, kjør «pnpm pipeline submit --candidate ${id} --step ${step}»)`,
  );

  log.push(`Status etter orkestrering: ${statusLine || "ingen kandidater"}.`);

  // Levedyktighets-gaten (ADR 0093, reviderer ADR 0089): tilbakeholdte kandidater
  // (blocked_on_ingredients) er et stopp for orkestratoren – de er for tynne til noen skår og kan
  // ikke avanseres autonomt (status mangler i STEP_BY_STATUS, så løkka rører dem ikke). Rapportér dem
  // tydelig, separat fra KI-handoff og manuell review: de venter på data fra agentkøen.
  const parkedLines = finalCandidates
    .filter((c) => c.status === "blocked_on_ingredients")
    .map((c) => `  - ${c.id}: ${c.lastError ?? "for tynn til noen skår"}`);
  if (parkedLines.length) {
    log.push(
      `Holdt tilbake (venter på ingrediensdata fra agentkøen; slippes videre av «resume-held-back»):\n${parkedLines.join("\n")}`,
    );
  }

  if (awaitingLines.length) {
    log.push(
      options.respond
        ? `Venter på KI-svar (svargiveren ga ikke gyldig svar):\n${awaitingLines.join("\n")}`
        : `Venter på KI-svar (ingen modellklient – Routine/agent tar over):\n${awaitingLines.join("\n")}`,
    );
  }
  if (notes.length) log.push(`Merknader:\n${notes.map((n) => `  - ${n}`).join("\n")}`);

  return { ok: true, message: log.join("\n\n") };
}
