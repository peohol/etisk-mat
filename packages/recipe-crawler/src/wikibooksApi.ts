import { WIKIBOOKS_COOKBOOK_ORIGIN, cookbookPageUrl } from "./seed";

/**
 * Tynt klientlag mot Wikibooks (ADR 0086, justert i ADR 0087). Dette er det ENESTE laget som gjør
 * nettverkskall i crawleren – robots-parsing, planlegging og bygging av innboks-elementer er
 * rene/offline (testbare). Vi henter STRUKTURERT wikitekst (ikke prosa-rendring/bilder) og lar
 * ekstraksjons-steget i pipelinen trekke ut feltene; ingen fri crawling utover frølisten.
 *
 * Vi henter wikiteksten via LESER-stien `/wiki/<tittel>?action=raw`, IKKE via MediaWiki action-API-et
 * på `/w/api.php`. Grunnen er robots.txt (ADR 0087): Wikimedia har `Disallow: /w/`, så `/w/api.php` er
 * nektet for vanlige bots, mens `/wiki/`-stien (den lesere henter) er tillatt. `?action=raw` gir den
 * samme strukturerte wikiteksten som action-API-et ville gitt, og er dessuten et LETTERE kall enn å
 * hente hele den rendrede HTML-siden – altså mer skånsomt mot kilden.
 */

/** Identifiserende User-Agent (Wikimedia UA-policy + ADR 0051). */
export const CRAWLER_USER_AGENT =
  "EtiskMatBot/0.1 (+https://www.etiskmat.no; kildebelagt oppskriftsplattform; recipe-crawler)";

export interface FetchOptions {
  /** Injiserbar fetch (test). Default: global fetch. */
  fetchImpl?: typeof fetch;
  /** Overstyr origin (test). Default: en.wikibooks.org. */
  origin?: string;
}

/** Henter robots.txt for origin som rå tekst. Kaster med forklarende melding ved ikke-OK svar. */
export async function fetchRobotsTxt(options: FetchOptions = {}): Promise<string> {
  const origin = options.origin ?? WIKIBOOKS_COOKBOOK_ORIGIN;
  const doFetch = options.fetchImpl ?? fetch;
  const response = await doFetch(`${origin}/robots.txt`, {
    headers: { "User-Agent": CRAWLER_USER_AGENT, Accept: "text/plain" },
  });
  if (!response.ok) {
    throw new Error(`robots.txt for ${origin} svarte ${response.status} ${response.statusText}.`);
  }
  return response.text();
}

/** Resultatet av en sidehenting: kanonisk tittel (etter redirect) + rå wikitekst + leservennlig URL. */
export interface CookbookPage {
  /** Forespurt tittel (frølisten). */
  requestedTitle: string;
  /** Kanonisk tittel etter at `#REDIRECT` er fulgt. */
  title: string;
  /** Rå wikitekst (strukturkilde for ekstraksjons-steget). */
  wikitext: string;
  /** Leservennlig side-URL (provenance). */
  url: string;
}

/** Maks antall `#REDIRECT`-hopp vi følger før vi gir opp (verner mot redirect-løkker). */
const MAX_REDIRECTS = 5;

/** HenteUrl for rå wikitekst på den robots-tillatte leser-stien: `/wiki/<tittel>?action=raw`. */
function rawWikitextUrl(title: string, origin: string): string {
  return `${cookbookPageUrl(title, origin)}?action=raw`;
}

/** Leser `#REDIRECT`-målet fra wikitekst (uten visningstekst/seksjons-anker), ellers `null`. */
function redirectTarget(wikitext: string): string | null {
  const match = wikitext.match(/^\s*#redirect\s*:?\s*\[\[\s*([^\]|#]+?)\s*(?:[#|][^\]]*)?\]\]/i);
  const target = match?.[1]?.trim();
  return target ? target : null;
}

/**
 * Henter wikiteksten for én Cookbook-side via leser-stien `?action=raw` og følger `#REDIRECT`
 * (slik action-API-et gjorde med `redirects=1`). Returnerer `null` når siden ikke finnes (HTTP 404
 * eller tom side) – crawleren hopper da trygt over den i stedet for å finne på innhold.
 */
export async function fetchCookbookPage(
  requestedTitle: string,
  options: FetchOptions = {},
): Promise<CookbookPage | null> {
  const origin = options.origin ?? WIKIBOOKS_COOKBOOK_ORIGIN;
  const doFetch = options.fetchImpl ?? fetch;
  let title = requestedTitle;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const response = await doFetch(rawWikitextUrl(title, origin), {
      headers: { "User-Agent": CRAWLER_USER_AGENT, Accept: "text/x-wiki, text/plain" },
    });
    if (response.status === 404) return null; // siden finnes ikke
    if (!response.ok) {
      throw new Error(
        `Wikibooks svarte ${response.status} ${response.statusText} for «${title}» (action=raw).`,
      );
    }
    const wikitext = await response.text();
    if (wikitext.trim() === "") return null; // tom side ⇒ behandles som manglende
    const target = redirectTarget(wikitext);
    if (target) {
      title = target;
      continue;
    }
    return { requestedTitle, title, wikitext, url: cookbookPageUrl(title, origin) };
  }
  throw new Error(`For mange #REDIRECT-hopp for «${requestedTitle}» (over ${MAX_REDIRECTS}).`);
}
