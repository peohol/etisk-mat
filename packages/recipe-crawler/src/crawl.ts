import { normalizeSourceUrlKey } from "@etisk-mat/domain";
import {
  WIKIBOOKS_COOKBOOK_ORIGIN,
  WIKIBOOKS_COOKBOOK_SEED,
  cookbookPageUrl,
  type CookbookSeed,
} from "./seed";
import { crawlDelaySeconds, isPathAllowed, parseRobotsTxt } from "./robots";
import {
  CRAWLER_USER_AGENT,
  fetchCookbookPage,
  fetchRobotsTxt,
  type CookbookPage,
  type FetchOptions,
} from "./wikibooksApi";

/**
 * Crawler-kjernen (ADR 0086/0087): henter et kuratert utvalg Wikibooks Cookbook-sider og bygger
 * innboks-elementer for import-pipelinen (ADR 0053). Planlegging og bygging er rene/testbare;
 * `crawlWikibooksCookbook` er det eneste som rører nettverket (via det injiserbare tynne henterlaget
 * som bruker leser-stien `/wiki/<tittel>?action=raw`).
 */

/** Innboks-elementet pipelinen forventer (samme form som worker-ens INBOX_ITEM_SCHEMA). */
export interface CrawledInboxItem {
  sourceRecordId: string;
  sourceUrl: string;
  sourceTitle: string;
  rawSourceContent: string;
}

export interface CrawlPlanEntry {
  seed: CookbookSeed;
  /** Leservennlig side-URL (provenance + seen-sjekk). */
  url: string;
  /** Sti robots.txt vurderes mot. */
  path: string;
}

export interface CrawlSkip {
  title: string;
  reason: string;
  /** Satt når siden alt er i kø, korpus eller arkiv (også når det først ses etter en redirect). */
  known?: true;
}

export interface CrawlPlan {
  toFetch: CrawlPlanEntry[];
  skipped: CrawlSkip[];
}

/** Sti-delen av side-URL-en (robots.txt vurderes mot stien). */
function pagePath(url: string): string {
  return new URL(url).pathname;
}

/**
 * Ren planlegger: dropper frø som allerede er sett (samme normaliserte kilde-URL som forfilteret
 * bruker, så vi ikke henter en side pipelinen allerede kjenner) og kapper til `limit`.
 */
export function planCrawl(params: {
  seeds?: readonly CookbookSeed[];
  seenUrlKeys?: ReadonlySet<string>;
  limit?: number;
  origin?: string;
}): CrawlPlan {
  const seeds = params.seeds ?? WIKIBOOKS_COOKBOOK_SEED;
  const seen = params.seenUrlKeys ?? new Set<string>();
  const origin = params.origin ?? WIKIBOOKS_COOKBOOK_ORIGIN;
  const toFetch: CrawlPlanEntry[] = [];
  const skipped: CrawlSkip[] = [];
  for (const seed of seeds) {
    if (params.limit !== undefined && toFetch.length >= params.limit) {
      skipped.push({ title: seed.title, reason: "over grensen (--limit)" });
      continue;
    }
    const url = cookbookPageUrl(seed.title, origin);
    if (seen.has(normalizeSourceUrlKey(url))) {
      skipped.push({
        title: seed.title,
        reason: "allerede sett (i kø/korpus/arkiv)",
        known: true,
      });
      continue;
    }
    toFetch.push({ seed, url, path: pagePath(url) });
  }
  return { toFetch, skipped };
}

/** Ren bygger: gjør en hentet side om til et innboks-element. */
export function buildInboxItem(sourceRecordId: string, page: CookbookPage): CrawledInboxItem {
  return {
    sourceRecordId,
    sourceUrl: page.url,
    sourceTitle: page.title,
    rawSourceContent: page.wikitext,
  };
}

/** Deterministisk, trygt innboks-filnavn fra en sidetittel. */
export function inboxFileName(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/^cookbook:/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `wikibooks-${slug || "ukjent"}.json`;
}

export interface CrawlOptions extends FetchOptions {
  sourceRecordId: string;
  seeds?: readonly CookbookSeed[];
  seenUrlKeys?: ReadonlySet<string>;
  limit?: number;
  /** Nedre grense for pause mellom kall (sekunder). Effektiv pause = max(robots-delay, dette). */
  minDelaySeconds?: number;
  /** Injiserbar pause (test). Default: ekte setTimeout. */
  sleepImpl?: (seconds: number) => Promise<void>;
}

export interface CrawlResult {
  items: CrawledInboxItem[];
  skipped: CrawlSkip[];
  /** Effektiv pause mellom kall (sekunder) – robots-delay eller minstegrensen. */
  delaySeconds: number;
}

const defaultSleep = (seconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, Math.round(seconds * 1000)));

/**
 * Henter de planlagte sidene fra Wikibooks (robots-respekt, identifiserende UA, rate limit,
 * snapshot via rå wikitekst) og returnerer innboks-elementer. Nektes en sti av robots.txt, hoppes
 * den over. Finnes ikke siden, hoppes den over (ingen oppdiktet oppskrift).
 */
export async function crawlWikibooksCookbook(options: CrawlOptions): Promise<CrawlResult> {
  const sleep = options.sleepImpl ?? defaultSleep;
  const robots = parseRobotsTxt(await fetchRobotsTxt(options));
  const delaySeconds = Math.max(
    options.minDelaySeconds ?? 1,
    crawlDelaySeconds(robots, CRAWLER_USER_AGENT) ?? 0,
  );

  // Ikke send `limit` inn i planleggingen: `limit` håndheves på antall faktiske INNBOKS-ELEMENTER i
  // henteløkka under (etter kanonisk redirect-dedup), slik at et frø som redirecter til en allerede-sett
  // side ikke spiser en limit-plass og dermed sulter et senere, gyldig frø (Codex P2). Direkte sette
  // URL-er filtreres uansett bort i `planCrawl` før dette.
  const plan = planCrawl({
    seeds: options.seeds,
    seenUrlKeys: options.seenUrlKeys,
    origin: options.origin,
  });

  const items: CrawledInboxItem[] = [];
  const skipped = [...plan.skipped];
  // Den kanoniske (post-redirect) URL-en er først kjent ETTER henting. `planCrawl` sjekker frøtittelens
  // URL, så et frø som redirecter til en allerede-sett side (f.eks. «Scrambled Eggs» → «Basic Scrambled
  // Eggs» som ligger i korpuset) slipper gjennom planleggingen. Vi re-sjekker derfor mot den kanoniske
  // URL-en her, og dedupliserer også to frø som redirecter til SAMME side i samme kjøring.
  const seen = options.seenUrlKeys ?? new Set<string>();
  const crawledCanonicalKeys = new Set<string>();
  let fetched = 0;
  for (const entry of plan.toFetch) {
    // Limit håndheves på antall faktiske innboks-elementer (etter kanonisk dedup), ikke på antall
    // planlagte/hentede sider – så redirect-duplikater ikke spiser limit-plasser.
    if (options.limit !== undefined && items.length >= options.limit) {
      skipped.push({ title: entry.seed.title, reason: "over grensen (--limit)" });
      continue;
    }
    // Etter at vi byttet til leser-stien `/wiki/<tittel>?action=raw` (ADR 0087) er stien vi FAKTISK
    // henter fra den samme `/wiki/…`-innholdsstien som vi sjekker her – så denne ene robots-sjekken
    // er korrekt og tilstrekkelig (sjekket sti == hentet sti). Det løser den gamle bekymringen om at
    // API-stien måtte sjekkes separat (Codex P1, PR #203). Redirect-mål holder seg innenfor `/wiki/`.
    if (!isPathAllowed(robots, CRAWLER_USER_AGENT, entry.path)) {
      skipped.push({ title: entry.seed.title, reason: `nektet av robots.txt (${entry.path})` });
      continue;
    }
    // Konservativ rate limit: vent mellom faktiske nettverkskall (ikke før det første).
    if (fetched > 0) await sleep(delaySeconds);
    fetched += 1;
    const page = await fetchCookbookPage(entry.seed.title, options);
    if (page === null) {
      skipped.push({ title: entry.seed.title, reason: "siden finnes ikke (sjekk frøtittelen)" });
      continue;
    }
    // Re-sjekk mot den kanoniske URL-en (etter redirect-oppløsning), så vi ikke lager et duplikat-
    // innboks-element for en side som allerede er i kø/korpus/arkiv under sin kanoniske tittel.
    const canonicalKey = normalizeSourceUrlKey(page.url);
    if (seen.has(canonicalKey) || crawledCanonicalKeys.has(canonicalKey)) {
      skipped.push({
        title: entry.seed.title,
        reason: `allerede sett (kanonisk «${page.title}» etter redirect)`,
        known: true,
      });
      continue;
    }
    crawledCanonicalKeys.add(canonicalKey);
    items.push(buildInboxItem(options.sourceRecordId, page));
  }

  return { items, skipped, delaySeconds };
}
