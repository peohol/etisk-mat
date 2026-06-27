import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { RecipeSubmission, RecipeSubmissionStatus } from "@etisk-mat/domain";
import {
  SupabaseRecipeSubmissionRepository,
  createSupabaseServerClient,
} from "@etisk-mat/repository";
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
}

/**
 * Trygt fil-navnsegment? Avviser sti-separatorer, null-byte og tomme id-er, så en crafted innsendings-id
 * («../../x») IKKE kan skrive et fil-innboks-element utenfor `inbox/` (sti-traversering). `Id` i domenet
 * er bare en ikke-tom streng, så vi kan ikke stole på at den er trygg som filnavn (samme funn som ADR 0113).
 */
function isSafePathSegment(value: string): boolean {
  return value.length > 0 && !/[/\\\0]/.test(value);
}

/** Verten admin-kilden (`src-admin-manual-entry`) ligger på – manuelle innsendinger må være «på huset». */
const ADMIN_HOST = "etiskmat.no";

/** Synket, on-domain kilde-URL for en admin-innsending – samme domene som `src-admin-manual-entry`. */
export function submissionSourceUrl(id: string): string {
  return `https://www.${ADMIN_HOST}/admin/innsendinger/${id}`;
}

/** Hostnavn uten ledende «www.» (lower-case), eller `undefined` for en ugyldig URL. */
function comparableHost(url: string): string | undefined {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return undefined;
  }
}

/**
 * Bærer innsendingen en EKSTERN kilde-URL (en ekte tredjepartskilde, ikke på etiskmat.no)? Da er den
 * ikke et manuelt originalbidrag, og skal IKKE importeres under den godkjente manuelle kilden
 * (`src-admin-manual-entry`) – det ville hvitvaske en ekstern kilde forbi crawle-policy-gaten
 * (CLAUDE.md-prinsipp 2). En tom/etiskmat.no-URL er «på huset» og greit.
 */
export function hasExternalSourceUrl(submission: RecipeSubmission): boolean {
  if (submission.sourceUrl === undefined) return false;
  const host = comparableHost(submission.sourceUrl);
  return host !== undefined && host !== ADMIN_HOST;
}

/** Bygger fil-innboks-elementet for en admin-innsending (validert mot `INBOX_ITEM_SCHEMA`). */
export function buildInboxItemFromSubmission(submission: RecipeSubmission): InboxItem {
  return INBOX_ITEM_SCHEMA.parse({
    sourceRecordId: "src-admin-manual-entry",
    sourceUrl: submissionSourceUrl(submission.id),
    ...(submission.sourceTitle !== undefined ? { sourceTitle: submission.sourceTitle } : {}),
    rawSourceContent: submission.rawText,
  });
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
    if (hasExternalSourceUrl(submission)) {
      lines.push(
        `  - ${submission.id}: HOPPET OVER (ekstern kilde-URL «${submission.sourceUrl}» – ikke manuelt ` +
          `originalbidrag; få kilden godkjent eller fjern URL-en. Status uendret).`,
      );
      skippedExternalCount += 1;
      continue;
    }

    const fileName = `submission-${submission.id}.json`;
    let item: InboxItem;
    try {
      item = buildInboxItemFromSubmission(submission);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      lines.push(`  - ${submission.id}: HOPPET OVER (ugyldig innboks-element: ${message}).`);
      continue;
    }

    if (dryRun) {
      lines.push(`  - ${submission.id}: ville skrevet inbox/${fileName} (queued).`);
      intakenCount += 1;
      continue;
    }

    await writeInboxFile(baseDir, fileName, item);
    // Flytt status FØR start-kjøring: én rad skal bare tas inn én gang. Flyttingen kan mislykkes på to
    // måter – `false` (rad ikke funnet) ELLER en kastet feil (Supabase-feil). Begge håndteres likt: vi
    // svelger feilen, teller den, løfter advarselen, og fortsetter med resten av innsendingene. Fil-
    // elementet ligger klart (deterministisk navn ⇒ trygt å overskrive); prefilterets fingeravtrykk-
    // dedup hindrer uansett en duplikatkandidat ved en senere intak. (Idempotent, ikke en hard CLI-feil.)
    let moved = false;
    let statusError: string | undefined;
    try {
      moved = await port.setStatus(submission.id, "queued", now().toISOString());
    } catch (error) {
      statusError = error instanceof Error ? error.message : String(error);
    }
    if (!moved) {
      failedStatusCount += 1;
      lines.push(
        `  - ${submission.id}: inbox/${fileName} skrevet, men status ble IKKE flyttet til «queued»` +
          `${statusError !== undefined ? ` (feil: ${statusError})` : ""} (raden står «inbox»).`,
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
