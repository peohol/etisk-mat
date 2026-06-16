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
  const doFetch = options.fetchImpl ?? fetch;

  let currentTitle = requestedTitle;
  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
    // `action=raw` på leser-stien gir samme rene wikitekst som API-et, men ligger under det
    // robots-tillatte `/wiki/`-navnerommet (ADR 0087).
    const response = await doFetch(`${cookbookPageUrl(currentTitle, origin)}?action=raw`, {
      headers: { "User-Agent": CRAWLER_USER_AGENT, Accept: "text/x-wiki" },
    });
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
