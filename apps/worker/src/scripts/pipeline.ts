import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ReviewResolution } from "@etisk-mat/domain";
import { validateOrThrow } from "@etisk-mat/validation";
import { handleStart, handleStatus, handleSubmit, type SubmitStep } from "../pipeline/pipelineCli";
import { handleAdapt } from "../pipeline/adaptations";
import { handleAvailability } from "../pipeline/availabilityCli";
import { handleCrawl } from "../pipeline/crawlCli";
import { handleOrchestrate } from "../pipeline/orchestrateCli";
import { handleApplyReviews } from "../pipeline/applyReviewsCli";
import { handleOrderedReruns } from "../pipeline/orderedRerunsCli";
import { createFilePipelineStores } from "../pipeline/fileStores";
import { listOutdatedSteps, listWorkflowSignals } from "../pipeline/orderedSteps";
import { handleOrderedRefetches } from "../pipeline/orderedRefetchesCli";
import { handleResumeHeldBack } from "../pipeline/resumeHeldBackCli";
import {
  buildLocalRecipeReviewDecisions,
  handleApplyRecipeReviews,
  staticDecisionsPort,
} from "../pipeline/applyRecipeReviewsCli";
import { handleApplyReviewIssues, staticResolutionsPort } from "../pipeline/applyReviewIssuesCli";
import { handleIntakeSubmissions } from "../pipeline/intakeSubmissionsCli";
import { handleReassess } from "../pipeline/reassessCli";
import { handleAcquireGaps } from "../pipeline/acquireGapsCli";
import { handleFillIn } from "../pipeline/fillInCli";
import { handleRegisterDeviations } from "../pipeline/registerDeviationsCli";
import { handleSetCategories } from "../pipeline/setCategoriesCli";
import { handleSetPortions } from "../pipeline/setPortionsCli";
import { handleWithdraw } from "../pipeline/withdrawCli";
import { handleSetStepFlow, listRecipesWithoutFlow } from "../pipeline/setStepFlowCli";

/**
 * Pipeline-CLI (ADR 0053): Routine-kjørbar oppskriftsimport uten API-nøkkel.
 *
 *   pnpm pipeline crawl [--limit N] [--dry-run]   (hent kuratert utvalg fra Wikibooks Cookbook → innboks, ADR 0086)
 *   pnpm pipeline run [--crawl] [--limit N] [--no-acquire-gaps] [--dry-run]   (orkestrator: crawl + start + alle deterministiske steg)
 *   pnpm pipeline start --inbox <filnavn i data/pipeline/inbox/>
 *   pnpm pipeline submit --candidate <id> --step <extract|standardize|dedup|canonicalize|evidence|score|explain|equip|review>
 *   pnpm pipeline acquire-gaps --candidate <id> [--dry-run]   (auto-innhent nye ingredienser før kanonisering, ADR 0076)
 *   pnpm pipeline apply-reviews [--dry-run]   (realiser admins ingrediens-review-beslutninger fra Supabase)
 *   pnpm pipeline resume-held-back [--dry-run]   (ta i bruk ingrediensavgjørelsene og slipp tilbakeholdte oppskrifter videre når dataene er på plass)
 *   pnpm pipeline apply-recipe-reviews [--approve <id[,id]>] [--reject <id[,id]>] [--note <tekst>] [--resolutions-file <sti>] [--dry-run]
 *       (publiser/forkast oppskrifter admin har vurdert; --approve/--reject = lokal beslutning uten Supabase, ADR 0082/0097;
 *        publisering nektes for kandidater med lagrede, ennå ikke anvendte resolusjoner – kjør apply-review-issues først, ADR 0161)
 *   pnpm pipeline apply-review-issues [--resolutions-file <sti>] [--dry-run]
 *       (effektuer admins review-resolusjoner: rett mengde/fjern linje osv.; Supabase eller lokal JSON-fil, ADR 0102/0103)
 *   pnpm pipeline refetch-ordered [--dry-run]   (hent kildesiden på nytt for bestilte oppskrifter; før apply-review-issues, ADR 20261226-n31x)
 *   pnpm pipeline rerun-ordered [--dry-run]   (kjør bestilte oppskrifter på nytt når bare koden er rettet, eller bare stegene; etter apply-recipe-reviews)
 *   pnpm pipeline outdated-steps              (steg etter de gamle reglene, og merker for tungvint arbeidsflyt, ADR 20261229-st09 og 20261231-h4rj)
 *   pnpm pipeline intake-submissions [--dry-run]   (broer admin-innboksen recipe_submissions → fil-pipelinen, ADR 0116)
 *   pnpm pipeline reassess [--dry-run]        (re-innta publiserte oppskrifter med utdaterte skårer)
 *   pnpm pipeline fill-in [--list | --candidate <id> [--apply]]   (admin fyller masse på tilbakeholdte oppskrifter, ADR 0095)
 *   pnpm pipeline set-categories <fil.json> [--dry-run]   (sett måltid, serveringsrolle og rettstype på oppskriftene i fila, #825)
 *   pnpm pipeline set-portions <fil.json> [--dry-run]   (sett standardporsjoner, kildens antall og tilbehør på oppskriftene i fila, ADR 20270101-h4x4)
 *   pnpm pipeline set-step-flow <fil.json> [--dry-run]   (sett rekkefølge, aktiv tid og tilsyn på stegene i oppskriftene i fila, ADR 20270101-6wx4)
 *   pnpm pipeline register-deviations <fil.json> [--dry-run]   (registrer avvik fra kilden, som agentkøen så retter, #881)
 *   pnpm pipeline adapt [--dry-run]   (kontroller tilpasningene i data/pipeline/adaptations/ og opprett nye ingredienser, ADR 20270102-vftf)
 *   pnpm pipeline availability [<ingrediens>=<søkeord>|<søkeord> …] [--dry-run]   (slå opp om varene er å få i norske butikker, ADR 20270102-vftf)
 *   pnpm pipeline withdraw <fil.json> [--dry-run]   (ta oppskrifter ut av bruk, med grunn, uten å slette dem, ADR 20270102-vftf)
 *   pnpm pipeline status
 *
 * Datakatalogen er data/pipeline/ i repo-roten (overstyr med PIPELINE_DATA_DIR).
 */

/** Kommandoer som leser én JSON-fil, og som kan prøves med `--dry-run`. */
const JSON_FILE_COMMANDS: Record<
  string,
  (
    baseDir: string,
    input: unknown,
    options: { dryRun: boolean },
  ) => Promise<{ ok: boolean; message: string }>
> = {
  "set-categories": handleSetCategories,
  "set-portions": handleSetPortions,
  "set-step-flow": handleSetStepFlow,
  "register-deviations": handleRegisterDeviations,
  withdraw: handleWithdraw,
};

function findRepoRoot(startDir: string): string {
  let dir = startDir;
  for (let i = 0; i < 10; i += 1) {
    if (existsSync(path.join(dir, "pnpm-workspace.yaml"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error(
    "Fant ikke repo-roten (pnpm-workspace.yaml). Kjør fra repoet eller sett PIPELINE_DATA_DIR.",
  );
}

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

/** Leser en lokal resolusjonsfil (ADR 0097): JSON-array av ReviewResolution → statisk port. */
async function loadResolutionsFilePort(
  file: string,
): Promise<ReturnType<typeof staticResolutionsPort>> {
  const raw = JSON.parse(await readFile(path.resolve(file), "utf8")) as unknown;
  if (!Array.isArray(raw)) {
    // Stille tom liste ville avvæpnet publiserings-guarden (ADR 0161) – feil høyt i stedet.
    throw new Error("filen må være en JSON-array av ReviewResolution-objekter");
  }
  return staticResolutionsPort(
    raw.map((item) => validateOrThrow(ReviewResolution, item, "ReviewResolution")),
  );
}

async function main(): Promise<number> {
  const baseDir =
    process.env.PIPELINE_DATA_DIR ?? path.join(findRepoRoot(process.cwd()), "data", "pipeline");
  const command = process.argv[2];

  if (command === "start") {
    const inbox = arg("inbox");
    if (!inbox) {
      console.error("Bruk: pnpm pipeline start --inbox <filnavn i data/pipeline/inbox/>");
      return 1;
    }
    const result = await handleStart(inbox, baseDir);
    console.log(result.message);
    return result.ok ? 0 : 1;
  }

  if (command === "submit") {
    const candidate = arg("candidate");
    const step = arg("step") as SubmitStep | undefined;
    if (
      !candidate ||
      !step ||
      ![
        "extract",
        "standardize",
        "dedup",
        "canonicalize",
        "evidence",
        "score",
        "explain",
        "equip",
        "review",
      ].includes(step)
    ) {
      console.error(
        "Bruk: pnpm pipeline submit --candidate <id> --step <extract|standardize|dedup|canonicalize|evidence|score|explain|equip|review>",
      );
      return 1;
    }
    const result = await handleSubmit(candidate, step, baseDir);
    console.log(result.message);
    return result.ok ? 0 : 1;
  }

  if (command === "crawl") {
    const limitArg = arg("limit");
    const result = await handleCrawl(baseDir, {
      dryRun: process.argv.includes("--dry-run"),
      limit: limitArg ? Number.parseInt(limitArg, 10) : undefined,
    });
    console.log(result.message);
    return result.ok ? 0 : 1;
  }

  if (command === "run") {
    const limitArg = arg("limit");
    const result = await handleOrchestrate(baseDir, {
      crawl: process.argv.includes("--crawl"),
      dryRun: process.argv.includes("--dry-run"),
      acquireGaps: !process.argv.includes("--no-acquire-gaps"),
      limit: limitArg ? Number.parseInt(limitArg, 10) : undefined,
    });
    console.log(result.message);
    return result.ok ? 0 : 1;
  }

  if (command === "acquire-gaps") {
    const candidate = arg("candidate");
    if (!candidate) {
      console.error("Bruk: pnpm pipeline acquire-gaps --candidate <id> [--dry-run]");
      return 1;
    }
    const result = await handleAcquireGaps(candidate, baseDir, {
      dryRun: process.argv.includes("--dry-run"),
    });
    console.log(result.message);
    return result.ok ? 0 : 1;
  }

  if (command === "apply-reviews") {
    const result = await handleApplyReviews(baseDir, {
      dryRun: process.argv.includes("--dry-run"),
    });
    console.log(result.message);
    return result.ok ? 0 : 1;
  }

  if (command === "rerun-ordered") {
    const result = await handleOrderedReruns(baseDir, {
      dryRun: process.argv.includes("--dry-run"),
    });
    console.log(result.message);
    return result.ok ? 0 : 1;
  }

  if (command === "outdated-steps") {
    const outdated = await listOutdatedSteps(baseDir);
    console.log([`Steg etter de gamle reglene: ${outdated.length}`, ...outdated].join("\n  "));
    const signals = await listWorkflowSignals(baseDir, createFilePipelineStores(baseDir));
    console.log(["Merker for arbeidsflyten (tips, ikke feil):", ...signals].join("\n  "));
    const withoutFlow = await listRecipesWithoutFlow(baseDir);
    console.log(
      [`Uten rekkefølge i stegene (set-step-flow): ${withoutFlow.length}`, ...withoutFlow].join(
        "\n  ",
      ),
    );
    return 0;
  }

  if (command === "adapt") {
    const result = await handleAdapt(baseDir, { dryRun: process.argv.includes("--dry-run") });
    console.log(result.message);
    return result.ok ? 0 : 1;
  }

  if (command === "availability") {
    const result = await handleAvailability(baseDir, {
      dryRun: process.argv.includes("--dry-run"),
      terms: process.argv.slice(3).filter((argument) => argument.includes("=")),
    });
    console.log(result.message);
    return result.ok ? 0 : 1;
  }

  if (command === "refetch-ordered") {
    const result = await handleOrderedRefetches(baseDir, {
      dryRun: process.argv.includes("--dry-run"),
    });
    console.log(result.message);
    return result.ok ? 0 : 1;
  }

  if (command === "resume-held-back") {
    const result = await handleResumeHeldBack(baseDir, {
      dryRun: process.argv.includes("--dry-run"),
    });
    console.log(result.message);
    return result.ok ? 0 : 1;
  }

  if (command === "apply-recipe-reviews") {
    // Lokal beslutningskilde (ADR 0097): admin avgir godkjenn/forkast direkte på CLI-en, uten
    // Supabase-nøkler. `--approve`/`--reject` tar komma-separerte kandidat-id-er. Uten dem brukes
    // Supabase-porten som før.
    const approve = arg("approve");
    const reject = arg("reject");
    const splitIds = (value: string | undefined): string[] =>
      value
        ? value
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    const useLocal = approve !== undefined || reject !== undefined;
    // Publiserings-guarden (ADR 0161) sjekker lagrede resolusjoner mot åpne issues. I det
    // Supabase-frie håndtrykket (ADR 0097) kan resolusjonene oppgis lokalt: --resolutions-file.
    const resolutionsFile = arg("resolutions-file");
    let guardResolutionsPort: ReturnType<typeof staticResolutionsPort> | undefined;
    if (resolutionsFile !== undefined) {
      try {
        guardResolutionsPort = await loadResolutionsFilePort(resolutionsFile);
      } catch (error) {
        console.error(
          `Kunne ikke lese --resolutions-file: ${error instanceof Error ? error.message : String(error)}`,
        );
        return 1;
      }
    }
    const result = await handleApplyRecipeReviews(baseDir, {
      dryRun: process.argv.includes("--dry-run"),
      ...(useLocal
        ? {
            decisions: staticDecisionsPort(
              buildLocalRecipeReviewDecisions({
                approve: splitIds(approve),
                reject: splitIds(reject),
                reviewedBy: arg("reviewed-by"),
                notes: arg("note"),
              }),
            ),
            // Nøkkelfritt håndtrykk (ADR 0097): uten --resolutions-file kan guarden ikke se noe å
            // sjekke – degradér til advarsel i stedet for å blokkere hele det Supabase-frie løpet.
            onGuardCheckFailure: "warn" as const,
          }
        : {}),
      ...(guardResolutionsPort ? { resolutions: guardResolutionsPort } : {}),
    });
    console.log(result.message);
    return result.ok ? 0 : 1;
  }

  if (command === "apply-review-issues") {
    // Effektuerer admins review-RESOLUSJONER (ADR 0102/0103). Default: Supabase. Lokalt håndtrykk
    // (ADR 0097): --resolutions-file <sti> til en JSON-array av ReviewResolution.
    const file = arg("resolutions-file");
    let resolutionsPort;
    if (file !== undefined) {
      try {
        resolutionsPort = await loadResolutionsFilePort(file);
      } catch (error) {
        console.error(
          `Kunne ikke lese --resolutions-file: ${error instanceof Error ? error.message : String(error)}`,
        );
        return 1;
      }
    }
    const result = await handleApplyReviewIssues(baseDir, {
      dryRun: process.argv.includes("--dry-run"),
      ...(resolutionsPort ? { resolutions: resolutionsPort } : {}),
    });
    console.log(result.message);
    return result.ok ? 0 : 1;
  }

  if (command === "intake-submissions") {
    const result = await handleIntakeSubmissions(baseDir, {
      dryRun: process.argv.includes("--dry-run"),
    });
    console.log(result.message);
    return result.ok ? 0 : 1;
  }

  if (command === "reassess") {
    const result = await handleReassess(baseDir, { dryRun: process.argv.includes("--dry-run") });
    console.log(result.message);
    return result.ok ? 0 : 1;
  }

  if (command === "fill-in") {
    const candidate = arg("candidate");
    const result = await handleFillIn(baseDir, {
      list: process.argv.includes("--list"),
      apply: process.argv.includes("--apply"),
      ...(candidate ? { candidateId: candidate } : {}),
    });
    console.log(result.message);
    return result.ok ? 0 : 1;
  }

  const jsonFileCommand = JSON_FILE_COMMANDS[command ?? ""];
  if (jsonFileCommand) {
    const file = process.argv.slice(3).find((value) => !value.startsWith("--"));
    if (!file) {
      console.error(`Bruk: pnpm pipeline ${command} <fil.json> [--dry-run]`);
      return 1;
    }
    // pnpm bytter mappe til apps/worker; INIT_CWD er mappa kommandoen ble skrevet i.
    const text = await readFile(path.resolve(process.env.INIT_CWD ?? "", file), "utf8");
    const result = await jsonFileCommand(baseDir, JSON.parse(text), {
      dryRun: process.argv.includes("--dry-run"),
    });
    console.log(result.message);
    return result.ok ? 0 : 1;
  }

  if (command === "status") {
    const result = await handleStatus(baseDir);
    console.log(result.message);
    return 0;
  }

  console.error(
    "Ukjent kommando. Bruk: pipeline crawl|run|start|submit|acquire-gaps|apply-reviews|resume-held-back|apply-recipe-reviews|apply-review-issues|refetch-ordered|rerun-ordered|outdated-steps|intake-submissions|reassess|fill-in|set-categories|set-portions|set-step-flow|register-deviations|adapt|availability|withdraw|status (se docs/runbooks/routine-oppskriftsimport.md).",
  );
  return 1;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error("Pipeline-CLI feilet:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
