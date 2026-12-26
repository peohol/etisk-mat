import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import {
  normalizeSourceUrlKey,
  submissionSourceUrl,
  type RecipeSubmission,
  type RecipeSubmissionStatus,
} from "@etisk-mat/domain";

import {
  SupabaseRecipeSubmissionRepository,
  createSupabaseServerClient,
} from "@etisk-mat/repository";
import {
  crawlWikibooksCookbook,
  crawlableRecipePage,
  submissionRoute,
  type CrawlableRecipePage,
} from "@etisk-mat/recipe-crawler";
import { collectSeenUrlKeys } from "./crawlCli";
import { INBOX_ITEM_SCHEMA, type InboxItem } from "./pipelineCli";
import { ensurePipelineDirs } from "./fileStores";

/**
 * Intaket som BROER admin-innboksen (`recipe_submissions`) til fil-pipelinen (ADR 0116, fase 3 av
 * visjonen i `docs/architecture/pipeline-admin-vision.md`).
 *
 * «Supabase som fasit, filer som innboks»: admin limer inn en oppskrift i admin-flaten → én rad i
 * `recipe_submissions` (status `inbox`, ADR 0110). Dette steget plukker opp `inbox`-radene, skriver
 * hver som et fil-innboks-element (`data/pipeline/inbox/submission-<id>.json`) som `pipeline start`
 * forstår, og flytter raden til `queued` så den ikke plukkes opp igjen.
 *
 * Ingen policy-unntak: den dedikerte kilden `src-admin-manual-entry` (manual_entry, approved, full,
 * recipe, manual) og en synket sourceUrl på etiskmat.no passerer den UENDREDE kildepolicy-gaten
 * (ADR 0051) i `pipeline start` akkurat som egne oppskrifter. Råteksten tolkes ikke her – det er
 * pipelinens ekstraksjons-/standardiseringssteg.
 *
 * En innsending med lenke til en kilde som er godkjent for oppskrifter (Wikibooks Cookbook), hentes av
 * crawleren under den kilden (ADR 20261226-0mm0); innlimt tekst brukes da ikke. Andre lenker tas aldri inn.
 *
 * Idempotent: fil-innboks-elementets navn er deterministisk per innsending (`submission-<id>.json`),
 * og prefilteret i `start` deduperer på kildens fingeravtrykk (synket URL er deterministisk per id),
 * så selv en dobbel intak gir ikke en duplikatkandidat.
 */

export interface IntakeSubmissionsResult {
  ok: boolean;
  message: string;
}

/** Minimal port mot admin-innboksen: list `inbox`-rader + flytt status til `queued`. */
export interface RecipeSubmissionsIntakePort {
  list(): Promise<RecipeSubmission[]>;
  setStatus(id: string, status: RecipeSubmissionStatus, now: string): Promise<boolean>;
}

export interface IntakeSubmissionsOptions {
  /** Vis planen uten å skrive fil-innboks-elementer eller flytte status. */
  dryRun?: boolean;
  /** Overstyrbar innboks-kilde (lokal/test). Default: Supabase via service-role. */
  submissions?: RecipeSubmissionsIntakePort;
  /** Klokke (test). Default: systemtid. */
  now?: () => Date;
  /** Injiserbar fetch og pause for lenker til godkjente kilder (test). */
  fetchImpl?: typeof fetch;
  sleepImpl?: (seconds: number) => Promise<void>;
}

/**
 * Trygt fil-navnsegment? Avviser sti-separatorer, null-byte og tomme id-er, så en crafted innsendings-id
 * («../../x») IKKE kan skrive et fil-innboks-element utenfor `inbox/` (sti-traversering). `Id` i domenet
 * er bare en ikke-tom streng, så vi kan ikke stole på at den er trygg som filnavn (samme funn som ADR 0113).
 */
function isSafePathSegment(value: string): boolean {
  return value.length > 0 && !/[/\\\0]/.test(value);
}

/** Bygger fil-innboks-elementet for en admin-innsending (validert mot `INBOX_ITEM_SCHEMA`). */
export function buildInboxItemFromSubmission(submission: RecipeSubmission): InboxItem {
  return INBOX_ITEM_SCHEMA.parse({
    sourceRecordId: "src-admin-manual-entry",
    sourceUrl: submissionSourceUrl(submission.id),
    ...(submission.sourceTitle !== undefined ? { sourceTitle: submission.sourceTitle } : {}),
    rawSourceContent: submission.rawText,
    submissionId: submission.id,
  });
}

/** Tak på sider hentet per kjøring (ingen tømming av kilden, ADR 0051). Resten tas i neste kjøring. */
export const MAX_LINKED_PAGES_PER_RUN = 10;

/** Pause før neste side når robots.txt ikke ber om mer (sekunder). */
const MIN_PAGE_DELAY_SECONDS = 1;

type LinkedIntake =
  | { kind: "item"; item: InboxItem; delaySeconds: number }
  /** Siden er kjent fra før; `redirected` når lenken peker videre til den kjente siden. */
  | { kind: "known"; redirected: boolean; delaySeconds?: number }
  | { kind: "failed"; reason: string; delaySeconds: number };

/** Henter siden en innsending lenker til, med crawlerens robots-, rate- og duplikatregler. */
async function fetchLinkedPage(
  submission: RecipeSubmission,
  page: CrawlableRecipePage,
  baseDir: string,
  options: Pick<IntakeSubmissionsOptions, "fetchImpl" | "sleepImpl">,
): Promise<LinkedIntake> {
  const seenUrlKeys = await collectSeenUrlKeys(baseDir);
  if (seenUrlKeys.has(normalizeSourceUrlKey(page.url))) return { kind: "known", redirected: false };
  try {
    const result = await crawlWikibooksCookbook({
      sourceRecordId: page.sourceRecordId,
      seeds: [{ title: page.title, note: `innsending ${submission.id}` }],
      seenUrlKeys,
      fetchImpl: options.fetchImpl,
      sleepImpl: options.sleepImpl,
    });
    const { delaySeconds } = result;
    const item = result.items[0];
    if (!item) {
      return result.skipped.some((entry) => entry.known)
        ? { kind: "known", redirected: true, delaySeconds }
        : {
            kind: "failed",
            reason: result.skipped[0]?.reason ?? "ingen side hentet",
            delaySeconds,
          };
    }
    // En redirect kan peke ut av kokeboka; da er det ikke en side kilden er godkjent for.
    if (!crawlableRecipePage(item.sourceUrl)) {
      return { kind: "failed", reason: `siden peker videre til ${item.sourceUrl}`, delaySeconds };
    }
    return {
      kind: "item",
      item: INBOX_ITEM_SCHEMA.parse({ ...item, submissionId: submission.id }),
      delaySeconds,
    };
  } catch (error) {
    return {
      kind: "failed",
      reason: error instanceof Error ? error.message : String(error),
      delaySeconds: MIN_PAGE_DELAY_SECONDS,
    };
  }
}

/** Statisk innboks-kilde (lokal/test) – ingen Supabase. Sporer status-flyttinger i en delt array. */
export function staticSubmissionsIntakePort(
  submissions: readonly RecipeSubmission[],
  statusChanges: { id: string; status: RecipeSubmissionStatus; now: string }[] = [],
): RecipeSubmissionsIntakePort {
  let current = [...submissions];
  return {
    list: async () => [...current],
    setStatus: async (id, status, now) => {
      const index = current.findIndex((submission) => submission.id === id);
      if (index === -1) return false;
      current = current.map((submission) =>
        submission.id === id ? { ...submission, status, updatedAt: now } : submission,
      );
      statusChanges.push({ id, status, now });
      return true;
    },
  };
}

/** Default-port: SupabaseRecipeSubmissionRepository (kobles til lat, kun ved bruk). */
function supabaseSubmissionsIntakePort(): RecipeSubmissionsIntakePort {
  let repo: SupabaseRecipeSubmissionRepository | undefined;
  const get = (): SupabaseRecipeSubmissionRepository =>
    (repo ??= SupabaseRecipeSubmissionRepository.fromSupabaseClient(createSupabaseServerClient()));
  return {
    list: () => get().list(),
    setStatus: (id, status, now) => get().setStatus(id, status, now),
  };
}

async function writeInboxFile(baseDir: string, fileName: string, item: InboxItem): Promise<void> {
  const inboxPath = path.join(baseDir, "inbox", fileName);
  await mkdir(path.dirname(inboxPath), { recursive: true });
  await writeFile(inboxPath, `${JSON.stringify(item, null, 2)}\n`, "utf8");
}

/** `pipeline intake-submissions [--dry-run]`: broer `recipe_submissions`-innboksen til fil-pipelinen. */
export async function handleIntakeSubmissions(
  baseDir: string,
  options: IntakeSubmissionsOptions = {},
): Promise<IntakeSubmissionsResult> {
  await ensurePipelineDirs(baseDir);

  const port = options.submissions ?? supabaseSubmissionsIntakePort();
  const dryRun = options.dryRun ?? false;
  const now = options.now ?? (() => new Date());

  let submissions: RecipeSubmission[];
  try {
    submissions = await port.list();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      message:
        `Kunne ikke hente admin-innsendinger fra Supabase: ${message}\n` +
        `  Sett SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (se .env.example).`,
    };
  }

  const pending = submissions.filter((submission) => submission.status === "inbox");
  if (pending.length === 0) {
    return { ok: true, message: "Ingen admin-innsendinger med status «inbox» å ta inn." };
  }

  const lines: string[] = [
    dryRun ? "TØRRKJØRING – ingenting er skrevet:" : "Admin-innsendinger tatt inn i fil-pipelinen:",
  ];
  let intakenCount = 0;
  let failedStatusCount = 0;
  let skippedExternalCount = 0;
  let linkedPages = 0;
  let nextPageDelay = 0;

  const sleep = options.sleepImpl ?? ((seconds: number) => wait(seconds * 1000));

  /**
   * Flytter status og gir `null`, eller en forklaring når raden ikke fantes eller lageret feilet. Én rad
   * som feiler, stopper ikke resten: den står «inbox» og tas trygt på nytt i neste kjøring.
   */
  const moveStatus = async (id: string, status: RecipeSubmissionStatus): Promise<string | null> => {
    try {
      if (await port.setStatus(id, status, now().toISOString())) return null;
      return " (raden står «inbox»)";
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return ` (feil: ${message}) (raden står «inbox»)`;
    }
  };

  for (const submission of pending) {
    // Sti-traversering: innsendings-id-en blir et filnavn-segment. `Id` er bare en ikke-tom streng,
    // så en crafted id («../x») kunne ellers skrevet utenfor inbox/. Hopp over og løft advarselen.
    if (!isSafePathSegment(submission.id)) {
      lines.push(`  - ${submission.id}: HOPPET OVER (usikker id for filnavn – status uendret).`);
      continue;
    }
    // Provenans-vern (prinsipp 2): en innsending med en ekstern kilde-URL er ikke et manuelt
    // originalbidrag og skal IKKE hvitvaskes inn under den godkjente manuelle kilden. Hopp over og la
    // raden stå (admin kan fjerne URL-en hvis det faktisk er eget bidrag, eller få kilden godkjent).
    // Er kilden godkjent for oppskrifter, hentes siden derfra under kildens egen id.
    const route = submissionRoute(submission);
    if (route.kind === "external") {
      lines.push(
        `  - ${submission.id}: HOPPET OVER (ekstern kilde-URL «${submission.sourceUrl}» – ikke manuelt ` +
          `originalbidrag; få kilden godkjent eller fjern URL-en. Status uendret).`,
      );
      skippedExternalCount += 1;
      continue;
    }

    const fileName = `submission-${submission.id}.json`;
    // Elementet kan ligge der fra en kjøring som ikke fikk flyttet status; en side hentes da ikke igjen.
    const alreadyWritten = existsSync(path.join(baseDir, "inbox", fileName));
    let item: InboxItem | undefined;
    if (route.kind === "own") {
      try {
        item = buildInboxItemFromSubmission(submission);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        lines.push(`  - ${submission.id}: HOPPET OVER (ugyldig innboks-element: ${message}).`);
        continue;
      }
    } else if (!alreadyWritten) {
      if (linkedPages >= MAX_LINKED_PAGES_PER_RUN) {
        lines.push(
          `  - ${submission.id}: VENTER (over ${MAX_LINKED_PAGES_PER_RUN} lenker i én kjøring; tas i neste).`,
        );
        continue;
      }
      linkedPages += 1;
      if (dryRun) {
        lines.push(`  - ${submission.id}: ville hentet ${route.page.url} (queued).`);
        intakenCount += 1;
        continue;
      }
      if (nextPageDelay > 0) await sleep(nextPageDelay);
      const linked = await fetchLinkedPage(submission, route.page, baseDir, options);
      nextPageDelay = linked.delaySeconds ?? nextPageDelay;
      if (linked.kind === "failed") {
        lines.push(
          `  - ${submission.id}: HOPPET OVER (${route.page.url}: ${linked.reason}. Status uendret).`,
        );
        continue;
      }
      if (linked.kind === "known") {
        // Siden er alt en kandidat, og innsendingen følger den. Pekte lenken videre til en kjent side,
        // kan den ikke kobles til kandidaten, så innsendingen avsluttes.
        const status = linked.redirected ? "discarded" : "queued";
        const problem = await moveStatus(submission.id, status);
        if (problem !== null) failedStatusCount += 1;
        lines.push(
          `  - ${submission.id}: oppskriften finnes fra før (${route.page.url}), ` +
            `${problem === null ? `status → ${status}` : `men status ble IKKE flyttet${problem}`}.`,
        );
        continue;
      }
      item = linked.item;
    }

    if (dryRun) {
      lines.push(`  - ${submission.id}: ville skrevet inbox/${fileName} (queued).`);
      intakenCount += 1;
      continue;
    }

    if (item) await writeInboxFile(baseDir, fileName, item);
    // Flytt status FØR start-kjøring: én rad skal bare tas inn én gang. Fil-elementet ligger klart
    // (deterministisk navn), og prefilterets fingeravtrykk-dedup hindrer uansett en duplikatkandidat.
    const problem = await moveStatus(submission.id, "queued");
    if (problem !== null) {
      failedStatusCount += 1;
      lines.push(
        `  - ${submission.id}: inbox/${fileName} skrevet, men status ble IKKE flyttet til «queued»${problem}.`,
      );
      continue;
    }
    intakenCount += 1;
    lines.push(`  - ${submission.id}: inbox/${fileName} skrevet, status → queued.`);
  }

  lines.push(
    `  Sum: ${intakenCount} tatt inn` +
      `${failedStatusCount > 0 ? `, ${failedStatusCount} med uflyttet status` : ""}` +
      `${skippedExternalCount > 0 ? `, ${skippedExternalCount} hoppet over (ekstern kilde-URL)` : ""}.`,
  );
  if (!dryRun && intakenCount > 0) {
    lines.push(
      "  Neste: kjør «pnpm pipeline start --inbox submission-<id>.json» (eller «pnpm pipeline run») " +
        "for å kjøre kandidaten gjennom stegene.",
    );
  }
  return { ok: true, message: lines.join("\n") };
}
