import {
  canRefetchCandidate,
  normalizeSourceUrlKey,
  type RecipeCandidate,
} from "@etisk-mat/domain";
import {
  crawlableRecipePage,
  crawlWikibooksCookbook,
  type CrawlResult,
  type FetchOptions,
} from "@etisk-mat/recipe-crawler";
import {
  clearWorkFiles,
  createFilePipelineStores,
  ensurePipelineDirs,
  listCandidates,
} from "./fileStores";
import { MAX_LINKED_PAGES_PER_RUN } from "./intakeSubmissionsCli";
import { readOwnRecipeText } from "./ownRecipes";
import {
  latestRefetchOrder,
  loadLatestOrders,
  type OrderedRerunsOptions,
} from "./orderedRerunsCli";
import {
  INBOX_ITEM_SCHEMA,
  type InboxItem,
  nextInstruction,
  readSource,
  writeExtractPrompt,
  writeSource,
  type CliResult,
} from "./pipelineCli";
import { advanceCandidate, type PipelineStores } from "./steps";

/**
 * Henter kildesiden på nytt for bestilte oppskrifter (ADR 20261226-n31x, #786). Er teksten endret, går
 * kandidaten tilbake til før ekstraksjonen og leses på nytt gjennom de samme stegene og den samme
 * publiseringsgaten. Det samme skjer med en uendret side når bestillingen sier det (`rereadUnchanged`, #862). Id-ene beholdes, og oppskriftsfila står urørt til den nye versjonen er lest ferdig.
 *
 * Bestillingene leses fra databasen, aldri fra teksten som fulgte med kjøringen. Bare sider crawleren har lov
 * til å hente, med de samme pausene og det samme taket per kjøring som lenkede innsendinger. Eierens egne
 * oppskrifter hentes ikke fra nettet: der er den nye teksten eierens svar i `own-recipes/` (#978).
 */

type Order = { candidate: RecipeCandidate; rereadUnchanged: boolean };
type CrawlOrder = Order & { title: string };

/** Den nye teksten, eller hvorfor det ikke finnes noen. */
type Fetched = { item: Omit<InboxItem, "submissionId"> } | { missing: string };

export type OrderedRefetchesOptions = OrderedRerunsOptions &
  Pick<FetchOptions, "fetchImpl" | "sleepImpl">;

const label = (candidate: RecipeCandidate) =>
  `${candidate.recipeId ?? candidate.id} (${candidate.id})`;

/** Hvorfor siden ikke ga en tekst å lese: den er flyttet, borte eller sperret. */
function describeMissingPage(
  { title }: CrawlOrder,
  result: CrawlResult,
  requested: readonly Order[],
): string {
  const skipped = result.skipped.find((entry) => entry.title === title);
  if (skipped) return skipped.reason;
  const known = new Set(requested.map(({ candidate }) => candidate.fingerprint));
  const moved = result.items.filter((item) => !known.has(normalizeSourceUrlKey(item.sourceUrl)));
  return `siden peker videre til en annen side${moved.length > 0 ? ` (${moved.map((item) => item.sourceUrl).join(", ")})` : ""}`;
}

function fetchedPage(order: CrawlOrder, result: CrawlResult, requested: readonly Order[]): Fetched {
  const item = result.items.find(
    ({ sourceUrl }) => normalizeSourceUrlKey(sourceUrl) === order.candidate.fingerprint,
  );
  return item ? { item } : { missing: describeMissingPage(order, result, requested) };
}

/** Ble et tidligere bytte til ny kildetekst avbrutt? `sourceCheckedAt` settes først når alt er på plass. */
const switchInterrupted = ({ sourceRefetchedAt, sourceCheckedAt }: RecipeCandidate): boolean =>
  sourceRefetchedAt !== undefined &&
  Date.parse(sourceCheckedAt ?? "1970-01-01T00:00:00Z") < Date.parse(sourceRefetchedAt);

/**
 * Tar den nye teksten i bruk, eller merker bare at siden er sjekket når den er uendret. Byttet kan gjentas
 * etter et avbrudd: den gamle kildeteksten fjernes først, og bestillingen er utført først til slutt.
 */
async function takeIntoUse(
  baseDir: string,
  { candidate, rereadUnchanged }: Order,
  fetched: Fetched,
  checkedAt: string,
  stores: PipelineStores,
): Promise<string> {
  const interrupted = switchInterrupted(candidate);
  if ("missing" in fetched && interrupted) {
    return `IKKE HENTET: ${fetched.missing}. Et tidligere bytte ble avbrutt, og oppskriften mangler kildetekst. Kjør kommandoen på nytt.`;
  }
  const unchanged =
    "item" in fetched &&
    !interrupted &&
    (await readSource(baseDir, candidate.id))?.trim() === fetched.item.rawSourceContent.trim();
  if ("missing" in fetched || (unchanged && !rereadUnchanged)) {
    // Sjekken lagres, så bestillingen er utført og kjøringen har noe å levere.
    await stores.candidates.save({ ...candidate, sourceCheckedAt: checkedAt });
    return "missing" in fetched
      ? `IKKE HENTET: ${fetched.missing}. Oppskriften er uendret.`
      : "siden er uendret siden sist. Oppskriften er uendret.";
  }
  const item = INBOX_ITEM_SCHEMA.parse({
    ...fetched.item,
    ...(candidate.submissionId ? { submissionId: candidate.submissionId } : {}),
  });
  await clearWorkFiles(baseDir, candidate.id);
  const moved = await advanceCandidate(
    candidate,
    "prefiltered",
    {
      sourceRefetchedAt: checkedAt,
      // Samme tidspunkt viser at den nye versjonen bygger på ny tekst, og ikke bare er regnet ut på nytt.
      ...(candidate.status === "published" ? { reworkStartedAt: checkedAt } : {}),
    },
    stores,
  );
  await writeExtractPrompt(baseDir, candidate.id, item);
  await writeSource(baseDir, candidate.id, item);
  await stores.candidates.save({ ...moved, sourceCheckedAt: checkedAt });
  return `${unchanged ? "siden er uendret, og leses på nytt" : "ny tekst hentet"} (→ prefiltered).\n  ${nextInstruction(baseDir, candidate.id, "extract")}`;
}

const done = (lines: readonly string[]): CliResult => ({
  ok: true,
  message: ["Kilden er hentet på nytt:", ...lines].join("\n"),
});

export async function handleOrderedRefetches(
  baseDir: string,
  options: OrderedRefetchesOptions = {},
): Promise<CliResult> {
  await ensurePipelineDirs(baseDir);
  const orderedAt = await loadLatestOrders(options);
  if (typeof orderedAt === "string") return { ok: false, message: orderedAt };

  const lines: string[] = [];
  const orders: CrawlOrder[] = [];
  const own: { order: Order; fetched: Fetched }[] = [];
  for (const candidate of await listCandidates(baseDir)) {
    const order = latestRefetchOrder(orderedAt, candidate.id);
    // Er kilden sjekket etter bestillingen, er den utført: kommandoen kan gjentas uten løkke.
    if (
      order === undefined ||
      Date.parse(candidate.sourceCheckedAt ?? candidate.discoveredAt) >= order.requestedAt
    ) {
      continue;
    }
    const { rereadUnchanged } = order;
    const page = crawlableRecipePage(candidate.sourceUrl);
    const answered = await readOwnRecipeText(baseDir, candidate);
    if (answered === undefined && page?.sourceRecordId !== candidate.sourceRecordId) {
      lines.push(`  - ${label(candidate)}: HOPPET OVER (kilden kan ikke hentes automatisk).`);
    } else if (!canRefetchCandidate(candidate.status)) {
      lines.push(`  - ${label(candidate)}: HOPPET OVER (status ${candidate.status}).`);
    } else if (answered !== undefined && "problems" in answered) {
      lines.push(
        `  - ${label(candidate)}: HOPPET OVER (svarene fra eieren kan ikke brukes). ${answered.problems.join(" ")}`,
      );
    } else if (answered !== undefined) {
      const { sourceRecordId, sourceUrl, sourceTitle } = candidate;
      const item = { sourceRecordId, sourceUrl, sourceTitle, rawSourceContent: answered.text };
      own.push({ order: { candidate, rereadUnchanged }, fetched: { item } });
    } else if (page) {
      orders.push({ candidate, title: page.title, rereadUnchanged });
    }
  }
  const requested = orders.slice(0, MAX_LINKED_PAGES_PER_RUN);
  for (const { candidate } of orders.slice(MAX_LINKED_PAGES_PER_RUN)) {
    lines.push(
      `  - ${label(candidate)}: VENTER (over ${MAX_LINKED_PAGES_PER_RUN} sider i én kjøring).`,
    );
  }
  const selected = [...own.map(({ order }) => order), ...requested];
  if (selected.length === 0) {
    return {
      ok: true,
      message: ["Ingen bestilte oppskrifter skal hentes på nytt.", ...lines].join("\n"),
    };
  }
  if (options.dryRun) {
    return {
      ok: true,
      message: [
        `Ville hentet kilden på nytt: ${selected.length}`,
        ...selected.map(({ candidate }) => `  - ${label(candidate)}: ${candidate.sourceUrl}`),
        ...lines,
      ].join("\n"),
    };
  }

  const checkedAt = (options.now ?? (() => new Date()))().toISOString();
  const stores = createFilePipelineStores(baseDir, { now: options.now });
  const use = async (order: Order, fetched: Fetched) => {
    const outcome = await takeIntoUse(baseDir, order, fetched, checkedAt, stores);
    lines.push(`  - ${label(order.candidate)}: ${outcome}`);
  };
  for (const { order, fetched } of own) await use(order, fetched);
  if (requested.length === 0) return done(lines);

  let result: CrawlResult;
  try {
    result = await crawlWikibooksCookbook({
      sourceRecordId: requested[0]!.candidate.sourceRecordId,
      seeds: requested.map(({ title }) => ({ title, note: "ny henting" })),
      fetchImpl: options.fetchImpl,
      sleepImpl: options.sleepImpl,
    });
  } catch (error) {
    return {
      ok: false,
      message: [
        `Kilden svarte ikke som ventet: ${error instanceof Error ? error.message : String(error)}`,
        own.length > 0
          ? "Bare eierens egne oppskrifter er oppdatert. Kjør kommandoen på nytt."
          : "Ingenting er endret. Kjør kommandoen på nytt.",
        ...lines,
      ].join("\n"),
    };
  }
  for (const order of requested) await use(order, fetchedPage(order, result, requested));
  return done(lines);
}
