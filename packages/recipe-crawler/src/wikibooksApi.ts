import { WIKIBOOKS_COOKBOOK_ORIGIN, cookbookPageUrl } from "./seed";

/**
 * Tynt klientlag mot Wikibooks Cookbook (ADR 0086/0087). Dette er det ENESTE laget som gjør
 * nettverkskall i crawleren – robots-parsing, planlegging og bygging av innboks-elementer er
 * rene/offline (testbare). Vi henter rå wikitekst via LESER-stien `/wiki/<tittel>?action=raw`
 * (robots-tillatt; `/w/`-API-et er Disallow-et, se ADR 0087) – strukturert wikitekst (ikke
 * prosa-rendring/bilder) som ekstraksjons-steget i pipelinen trekker feltene ut av; ingen fri
 * crawling utover frølisten.
 */

/** Identifiserende User-Agent (Wikimedia UA-policy + ADR 0051). */
export const CRAWLER_USER_AGENT =
  "EtiskMatBot/0.1 (+https://www.etiskmat.no; kildebelagt oppskriftsplattform; recipe-crawler)";

export interface FetchOptions {
  /** Injiserbar fetch (test). Default: global fetch. */
  fetchImpl?: typeof fetch;
  /** Overstyr origin (test). Default: en.wikibooks.org. */
  origin?: string;
  /** Injiserbar pause i sekunder (test). Default: ekte setTimeout. */
  sleepImpl?: (seconds: number) => Promise<void>;
  /**
   * Korteste pause mellom to sidekall, også før et nytt forsøk. Crawleren setter den til den lengste av
   * denne og robots `Crawl-delay`. Default: {@link DEFAULT_MIN_DELAY_SECONDS}.
   */
  minDelaySeconds?: number;
}

/**
 * Pausen mellom sidekall når robots.txt ikke ber om en lengre. Wikibooks avviste oss (429) med 3–7
 * sekunders mellomrom og slapp oss gjennom med 15 (26.12.2026); hentingen går i bakgrunnen, så den haster ikke.
 */
export const DEFAULT_MIN_DELAY_SECONDS = 15;

/** Svar som betyr «prøv igjen senere», ikke at siden mangler eller er sperret. */
const TEMPORARY_REFUSALS: ReadonlySet<number> = new Set([429, 503]);
/** Pause når kilden ikke oppgir `Retry-After`. */
const DEFAULT_RETRY_AFTER_SECONDS = 60;
/** Nye forsøk per side før den får vente til neste henting. Wikibooks avviste 4 av 14 kall 28.12.2026. */
const MAX_RETRIES = 3;
/** Ber kilden om lengre pause enn dette, venter siden til neste kjøring i stedet. */
const MAX_RETRY_AFTER_SECONDS = 120;

export const defaultSleep = (seconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, Math.round(seconds * 1000)));

/** `Retry-After` som sekunder. Headeren kan være et antall sekunder eller et tidspunkt. */
function retryAfterSeconds(response: Response): number {
  const header = response.headers.get("Retry-After")?.trim();
  if (!header) return DEFAULT_RETRY_AFTER_SECONDS;
  const seconds = /^\d+$/.test(header) ? Number(header) : (Date.parse(header) - Date.now()) / 1000;
  if (Number.isNaN(seconds)) return DEFAULT_RETRY_AFTER_SECONDS;
  return Math.max(1, Math.ceil(seconds));
}

/**
 * Ett kall mot kilden, med inntil {@link MAX_RETRIES} nye forsøk når kilden midlertidig avviser oss (429/503).
 * Pausen er den lengste av det kilden ber om i svaret og `minDelaySeconds`, og dobles for hver avvisning opp
 * til {@link MAX_RETRY_AFTER_SECONDS}. Avvises vi hver gang, eller vil kilden ha en lengre pause enn det,
 * returneres avvisningen.
 */
async function requestSource(
  url: string,
  accept: string,
  options: FetchOptions,
): Promise<Response> {
  const doFetch = options.fetchImpl ?? fetch;
  const sleep = options.sleepImpl ?? defaultSleep;
  const request = () =>
    doFetch(url, { headers: { "User-Agent": CRAWLER_USER_AGENT, Accept: accept } });
  let response = await request();
  for (let retry = 0; retry < MAX_RETRIES; retry++) {
    if (!TEMPORARY_REFUSALS.has(response.status)) break;
    const pause = Math.max(
      retryAfterSeconds(response),
      options.minDelaySeconds ?? DEFAULT_MIN_DELAY_SECONDS,
    );
    if (pause > MAX_RETRY_AFTER_SECONDS) break;
    await sleep(Math.min(pause * 2 ** retry, MAX_RETRY_AFTER_SECONDS));
    response = await request();
  }
  return response;
}

/** Henter robots.txt for origin som rå tekst. Kaster med forklarende melding ved ikke-OK svar. */
export async function fetchRobotsTxt(options: FetchOptions = {}): Promise<string> {
  const origin = options.origin ?? WIKIBOOKS_COOKBOOK_ORIGIN;
  const response = await requestSource(`${origin}/robots.txt`, "text/plain", options);
  if (!response.ok) {
    throw new Error(`robots.txt for ${origin} svarte ${response.status} ${response.statusText}.`);
  }
  return response.text();
}

/** Resultatet av en sidehenting: kanonisk tittel + rå wikitekst + leservennlig URL. */
export interface CookbookPage {
  /** Forespurt tittel (frølisten). */
  requestedTitle: string;
  /** Kanonisk tittel etter redirect-oppløsning. */
  title: string;
  /** Rå wikitekst (strukturkilde for ekstraksjons-steget). */
  wikitext: string;
  /** Leservennlig side-URL (provenance), peker på den kanoniske tittelen. */
  url: string;
}

/** Maks antall `#REDIRECT`-hopp før vi gir opp (vern mot redirect-løkker). */
const MAX_REDIRECT_HOPS = 5;

/**
 * Plukker redirect-målet ut av en wikitekst som starter med `#REDIRECT [[Mål]]`. Returnerer den
 * rensede måltittelen (uten `#seksjon` og `|etikett`), eller `null` hvis det ikke er en redirect.
 */
function parseRedirectTarget(wikitext: string): string | null {
  const match = /^\s*#redirect\s*\[\[([^\]]+)\]\]/i.exec(wikitext);
  const inner = match?.[1];
  if (inner === undefined) return null;
  // Strip av valgfri `#seksjon` og `|etikett`; behold ren tittel.
  const target = inner.split("#")[0]?.split("|")[0]?.trim() ?? "";
  return target.length > 0 ? target : null;
}

/**
 * Henter wikiteksten for én Cookbook-side via LESER-stien `/wiki/<tittel>?action=raw` (ADR 0087).
 * `action=raw` følger IKKE MediaWiki-redirects, så vi følger `#REDIRECT [[Mål]]` selv (maks
 * {@link MAX_REDIRECT_HOPS} hopp) og bruker den endelige, kanoniske tittelen i både `title` og
 * `url` (provenance). Returnerer `null` når siden ikke finnes / er tom (frøtittelen er feil) –
 * crawleren hopper da trygt over den i stedet for å finne på innhold.
 */
export async function fetchCookbookPage(
  requestedTitle: string,
  options: FetchOptions = {},
): Promise<CookbookPage | null> {
  const origin = options.origin ?? WIKIBOOKS_COOKBOOK_ORIGIN;

  let currentTitle = requestedTitle;
  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
    if (hop > 0) {
      await (options.sleepImpl ?? defaultSleep)(
        options.minDelaySeconds ?? DEFAULT_MIN_DELAY_SECONDS,
      );
    }
    // `action=raw` på leser-stien gir samme rene wikitekst som API-et, men ligger under det
    // robots-tillatte `/wiki/`-navnerommet (ADR 0087).
    const response = await requestSource(
      `${cookbookPageUrl(currentTitle, origin)}?action=raw`,
      "text/x-wiki",
      options,
    );
    if (response.status === 404) return null;
    if (!response.ok) {
      throw new Error(
        `Wikibooks (leser-stien, action=raw) svarte ${response.status} ${response.statusText} for «${currentTitle}».`,
      );
    }
    const wikitext = await response.text();
    if (wikitext.trim() === "") return null;

    const redirectTarget = parseRedirectTarget(wikitext);
    if (redirectTarget === null) {
      return {
        requestedTitle,
        title: currentTitle,
        wikitext,
        url: cookbookPageUrl(currentTitle, origin),
      };
    }
    currentTitle = redirectTarget;
  }
  throw new Error(
    `For mange redirects (over ${MAX_REDIRECT_HOPS}) fra «${requestedTitle}» – mulig redirect-løkke.`,
  );
}
