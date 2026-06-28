import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { normalizeSourceUrlKey } from "@etisk-mat/domain";
import { findSourceRecord, isApprovedForFullUse } from "@etisk-mat/sources";
import {
  crawlWikibooksCookbook,
  inboxFileName,
  planCrawl,
  type CookbookSeed,
  type CrawledInboxItem,
} from "@etisk-mat/recipe-crawler";
import { ensurePipelineDirs, listCandidates, listImportedRecipes } from "./fileStores";
import type { CliResult } from "./pipelineCli";

/**
 * `pnpm pipeline crawl` (ADR 0086): henter et kuratert utvalg Wikibooks Cookbook-oppskrifter og
 * skriver dem som innboks-elementer i `data/pipeline/inbox/`. Deretter overtar den vanlige
 * pipelinen (`start` → … → `review`). Crawleren respekterer robots.txt, identifiserer seg, og
 * rate-limiter; den henter ALDRI sider den allerede har sett (kø/korpus/arkiv) – samme normaliserte
 * URL-nøkkel som forfilteret.
 */

const WIKIBOOKS_SOURCE_ID = "src-wikibooks-cookbook";

export interface CrawlCliOptions {
  dryRun?: boolean;
  limit?: number;
  sourceRecordId?: string;
  seeds?: readonly CookbookSeed[];
  /** Injiserbar fetch (test). Default: global fetch (live henting). */
  fetchImpl?: typeof fetch;
  /** Injiserbar pause (test). */
  sleepImpl?: (seconds: number) => Promise<void>;
}

/** Samler de normaliserte kilde-URL-nøklene pipelinen allerede kjenner (kø + korpus + innboks). */
async function collectSeenUrlKeys(baseDir: string): Promise<Set<string>> {
  const seen = new Set<string>();
  const add = (url: string | undefined): void => {
    if (!url) return;
    try {
      seen.add(normalizeSourceUrlKey(url));
    } catch {
      /* ugyldig URL – ignorer */
    }
  };
  for (const candidate of await listCandidates(baseDir)) add(candidate.sourceUrl);
  for (const imported of await listImportedRecipes(baseDir)) add(imported.recipe.source.url);
  // Allerede køede innboks-elementer (re-kjøring av crawl skal ikke duplisere).
  const inboxDir = path.join(baseDir, "inbox");
  const files = await readdir(inboxDir).catch(() => [] as string[]);
  for (const file of files) {
    if (!file.endsWith(".json")) continue;
    try {
      const item = JSON.parse(await readFile(path.join(inboxDir, file), "utf8")) as {
        sourceUrl?: string;
      };
      add(item.sourceUrl);
    } catch {
      /* ufullstendig fil – ignorer */
    }
  }
  return seen;
}

export async function handleCrawl(
  baseDir: string,
  options: CrawlCliOptions = {},
): Promise<CliResult> {
  await ensurePipelineDirs(baseDir);
  const sourceRecordId = options.sourceRecordId ?? WIKIBOOKS_SOURCE_ID;

  // Tidlig, vennlig gate: kilden må være godkjent for full bruk + recipe (ADR 0051). Selve
  // import-gaten håndheves uansett i `start`, men vi unngår å skrive innboks-elementer som blir
  // avvist senere.
  const record = findSourceRecord(sourceRecordId);
  if (!record || !isApprovedForFullUse(record) || !record.allowedForDimensions.includes("recipe")) {
    return {
      ok: false,
      message: `Kilden «${sourceRecordId}» er ikke godkjent for recipe-crawling (krever approved + allowedUse: full + recipe i kilderegisteret).`,
    };
  }

  const seenUrlKeys = await collectSeenUrlKeys(baseDir);

  // Dry-run: ren planlegging/rapportering UTEN nettverk (henter verken robots.txt eller sider).
  // Speiler runbookens «henter ikke»-løfte og fungerer i egress-restriktive miljøer (Codex P2).
  if (options.dryRun) {
    const plan = planCrawl({ seeds: options.seeds, seenUrlKeys, limit: options.limit });
    const wouldFetch = plan.toFetch.map((e) => `  - ${inboxFileName(e.seed.title)} (${e.url})`);
    const skippedLines = plan.skipped.map((s) => `  - ${s.title}: ${s.reason}`);
    return {
      ok: true,
      message: [
        `DRY-RUN (planlegging, ingen henting): ville hentet ${plan.toFetch.length} oppskrift(er). robots.txt + rate limit håndheves først ved reell henting.`,
        wouldFetch.length
          ? `Ville skrevet:\n${wouldFetch.join("\n")}`
          : "Ingen nye innboks-elementer.",
        skippedLines.length ? `Hoppet over:\n${skippedLines.join("\n")}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    };
  }

  let result: Awaited<ReturnType<typeof crawlWikibooksCookbook>>;
  try {
    result = await crawlWikibooksCookbook({
      sourceRecordId,
      seeds: options.seeds,
      seenUrlKeys,
      limit: options.limit,
      fetchImpl: options.fetchImpl,
      sleepImpl: options.sleepImpl,
    });
  } catch (error) {
    return {
      ok: false,
      message: `Crawling feilet (nettverk/robots): ${error instanceof Error ? error.message : String(error)}. Er Wikibooks i egress-allowlisten?`,
    };
  }

  const written: string[] = [];
  for (const item of result.items) {
    const fileName = inboxFileName(item.sourceTitle);
    await writeInboxItem(baseDir, fileName, item);
    written.push(fileName);
  }

  const skippedLines = result.skipped.map((s) => `  - ${s.title}: ${s.reason}`);
  return {
    ok: true,
    message: [
      `Crawlet ${result.items.length} oppskrift(er) → innboks (pause ${result.delaySeconds}s mellom kall).`,
      written.length
        ? `Innboks-elementer:\n${written.map((w) => `  - ${w}`).join("\n")}`
        : "Ingen nye innboks-elementer.",
      skippedLines.length ? `Hoppet over:\n${skippedLines.join("\n")}` : "",
      "Neste: kjør «pnpm pipeline run» (orkestrator) eller «pnpm pipeline start --inbox <fil>».",
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

async function writeInboxItem(
  baseDir: string,
  fileName: string,
  item: CrawledInboxItem,
): Promise<void> {
  const inboxDir = path.join(baseDir, "inbox");
  await mkdir(inboxDir, { recursive: true });
  await writeFile(path.join(inboxDir, fileName), `${JSON.stringify(item, null, 2)}\n`, "utf8");
}
