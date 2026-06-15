import { normalizeSourceUrlKey } from "@etisk-mat/domain";
import {
  WIKIBOOKS_COOKBOOK_ORIGIN,
  WIKIBOOKS_COOKBOOK_SEED,
  cookbookPageUrl,
  type CookbookSeed,
} from "./seed";
import {
  crawlDelaySeconds,
  isPathAllowed,
  parseRobotsTxt,
} from "./robots";
import {
  CRAWLER_USER_AGENT,
  fetchCookbookPage,
  fetchRobotsTxt,
  type CookbookPage,
  type FetchOptions,
} from "./wikibooksApi";

/**
 * Crawler-kjernen (ADR 0086): henter et kuratert utvalg Wikibooks Cookbook-sider og bygger
 * innboks-elementer for import-pipelinen (ADR 0053). Planlegging og bygging er rene/testbare;
 * `crawlWikibooksCookbook` er det eneste som rører nettverket (via det injiserbare tynne API-laget).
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

export interface CrawlPlan {
  toFetch: CrawlPlanEntry[];
  skipped: { title: string; reason: string }[];
}

/** Sti-delen av side-URL-en (robots.txt vurderes mot stien). */
function pagePath(url: string): string {
  return new URL(url).pathname;
}

/** Stien crawleren faktisk HENTER fra (MediaWiki-API-et), som robots også må tillate. */
export const WIKIBOOKS_API_PATH = "/w/api.php";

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
  const skipped: { title: string; reason: string }[] = [];
  for (const seed of seeds) {
    if (params.limit !== undefined && toFetch.length >= params.limit) {
      skipped.push({ title: seed.title, reason: "over grensen (--limit)" });
      continue;
    }
    const url = cookbookPageUrl(seed.title, origin);
    if (seen.has(normalizeSourceUrlKey(url))) {
      skipped.push({ title: seed.title, reason: "allerede sett (i kø/korpus/arkiv)" });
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
  skipped: { title: string; reason: string }[];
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

  const plan = planCrawl({
    seeds: options.seeds,
    seenUrlKeys: options.seenUrlKeys,
    limit: options.limit,
    origin: options.origin,
  });

  // robots.txt må tillate BÅDE innholdssiden (/wiki/…) OG endepunktet vi faktisk henter fra
  // (/w/api.php). Sjekkes API-stien bare på innholdsstien, kan vi ende opp med å hente en
  // robots-nektet endepunkt mens vi rapporterer at vi respekterte robots (Codex P1, PR #203).
  const apiAllowed = isPathAllowed(robots, CRAWLER_USER_AGENT, WIKIBOOKS_API_PATH);

  const items: CrawledInboxItem[] = [];
  const skipped = [...plan.skipped];
  let fetched = 0;
  for (const entry of plan.toFetch) {
    if (!apiAllowed) {
      skipped.push({
        title: entry.seed.title,
        reason: `nektet av robots.txt (API-endepunktet ${WIKIBOOKS_API_PATH})`,
      });
      continue;
    }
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
    items.push(buildInboxItem(options.sourceRecordId, page));
  }

  return { items, skipped, delaySeconds };
}
