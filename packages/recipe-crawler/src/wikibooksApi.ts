import { z } from "zod";
import { WIKIBOOKS_COOKBOOK_ORIGIN, cookbookPageUrl } from "./seed";

/**
 * Tynt klientlag mot Wikibooks' åpne MediaWiki-API (ADR 0086). Dette er det ENESTE laget som gjør
 * nettverkskall i crawleren – robots-parsing, planlegging og bygging av innboks-elementer er
 * rene/offline (testbare). Vi henter STRUKTURERT wikitekst (ikke prosa-rendring/bilder) og lar
 * ekstraksjons-steget i pipelinen trekke ut feltene; ingen fri crawling utover frølisten.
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

function headers(): Record<string, string> {
  return { "User-Agent": CRAWLER_USER_AGENT, Accept: "application/json" };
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

/** Resultatet av en sidehenting: kanonisk tittel + revisjon + rå wikitekst + leservennlig URL. */
export interface CookbookPage {
  /** Forespurt tittel (frølisten). */
  requestedTitle: string;
  /** Kanonisk tittel etter redirect-oppløsning. */
  title: string;
  pageId: number;
  revisionId: number;
  /** Rå wikitekst (strukturkilde for ekstraksjons-steget). */
  wikitext: string;
  /** Leservennlig side-URL (provenance). */
  url: string;
}

const QueryResponse = z.object({
  query: z
    .object({
      pages: z
        .array(
          z.object({
            pageid: z.number().optional(),
            title: z.string(),
            missing: z.boolean().optional(),
            revisions: z
              .array(
                z.object({
                  revid: z.number(),
                  slots: z.object({
                    main: z.object({ content: z.string() }),
                  }),
                }),
              )
              .optional(),
          }),
        )
        .optional(),
    })
    .optional(),
});

/**
 * Henter wikiteksten for én Cookbook-side via `action=query&prop=revisions` (følger redirects).
 * Returnerer `null` når siden ikke finnes (frøtittelen er feil) – crawleren hopper da trygt over
 * den i stedet for å finne på innhold.
 */
export async function fetchCookbookPage(
  requestedTitle: string,
  options: FetchOptions = {},
): Promise<CookbookPage | null> {
  const origin = options.origin ?? WIKIBOOKS_COOKBOOK_ORIGIN;
  const doFetch = options.fetchImpl ?? fetch;
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    prop: "revisions",
    rvprop: "ids|content",
    rvslots: "main",
    redirects: "1",
    titles: requestedTitle,
  });
  const response = await doFetch(`${origin}/w/api.php?${params.toString()}`, { headers: headers() });
  if (!response.ok) {
    throw new Error(
      `Wikibooks-API-et svarte ${response.status} ${response.statusText} for «${requestedTitle}».`,
    );
  }
  const parsed = QueryResponse.parse(await response.json());
  const page = parsed.query?.pages?.[0];
  if (!page || page.missing || page.pageid === undefined) return null;
  const revision = page.revisions?.[0];
  if (!revision) return null;
  return {
    requestedTitle,
    title: page.title,
    pageId: page.pageid,
    revisionId: revision.revid,
    wikitext: revision.slots.main.content,
    url: cookbookPageUrl(page.title, origin),
  };
}
