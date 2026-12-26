import { hasExternalSourceUrl, type RecipeSubmission } from "@etisk-mat/domain";
import { findSourceRecord, isApprovedForFullUse } from "@etisk-mat/sources";
import { WIKIBOOKS_COOKBOOK_ORIGIN, cookbookPageUrl } from "./seed";

/**
 * Hvilken vei en innsendt oppskrift tar (ADR 0116, ADR 20261226-0mm0). Samme regel for skjemaet i admin,
 * agent-API-et og intaket, så en lenke som godtas i skjemaet, også kan hentes av pipelinen.
 */

export const WIKIBOOKS_SOURCE_ID = "src-wikibooks-cookbook";

/** En side crawleren kan hente fra en kilde som er godkjent for oppskrifter. */
export interface CrawlableRecipePage {
  sourceRecordId: string;
  /** MediaWiki-tittelen crawleren henter. */
  title: string;
  /** Kanonisk side-URL (før en eventuell redirect på kilden). */
  url: string;
}

export type SubmissionRoute =
  /** Eget bidrag: den innlimte teksten er råkilden. */
  | { kind: "own" }
  /** Lenke til en godkjent kilde: siden hentes av crawleren, og innlimt tekst brukes ikke. */
  | { kind: "approved_link"; page: CrawlableRecipePage }
  /** Lenke til noe annet: tas ikke inn (prinsipp 2). */
  | { kind: "external" };

const WIKIBOOKS_HOSTS = new Set([
  new URL(WIKIBOOKS_COOKBOOK_ORIGIN).hostname,
  "en.m.wikibooks.org", // mobilutgaven av samme side
]);

/** Tegn MediaWiki ikke tillater i titler, pluss «?» (ville blitt en spørring) og kontrolltegn. */
const ILLEGAL_TITLE_CHARACTERS = /[?#<>[\]{}|\p{Cc}]/u;
const RELATIVE_PATH_SEGMENT = /(^|\/)\.{1,2}(\/|$)/;

/** Er kilden godkjent for oppskrifter i kilderegisteret (approved + full + `recipe`, ADR 0051)? */
export function isApprovedRecipeSource(sourceRecordId: string): boolean {
  const record = findSourceRecord(sourceRecordId);
  return (
    record !== undefined &&
    isApprovedForFullUse(record) &&
    record.allowedForDimensions.includes("recipe")
  );
}

/** Tittelen på Cookbook-siden en URL peker til, eller `null` når det ikke er en slik side. */
export function cookbookTitleFromUrl(url: string): string | null {
  let title: string;
  try {
    const parsed = new URL(url);
    if (!WIKIBOOKS_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    const match = /^\/wiki\/cookbook(?::|%3a)(.+)$/i.exec(parsed.pathname);
    if (!match?.[1]) return null;
    title = decodeURIComponent(match[1]).replace(/_/g, " ").trim();
  } catch {
    return null;
  }
  if (title === "" || ILLEGAL_TITLE_CHARACTERS.test(title)) return null;
  if (RELATIVE_PATH_SEGMENT.test(`Cookbook:${title}`) || RELATIVE_PATH_SEGMENT.test(title)) {
    return null;
  }
  return `Cookbook:${title}`;
}

/** Siden crawleren kan hente for en URL, eller `null` når kilden ikke er godkjent eller ikke støttes. */
export function crawlableRecipePage(url: string): CrawlableRecipePage | null {
  const title = cookbookTitleFromUrl(url);
  if (title === null || !isApprovedRecipeSource(WIKIBOOKS_SOURCE_ID)) return null;
  return { sourceRecordId: WIKIBOOKS_SOURCE_ID, title, url: cookbookPageUrl(title) };
}

export function submissionRoute(submission: Pick<RecipeSubmission, "sourceUrl">): SubmissionRoute {
  if (submission.sourceUrl === undefined || !hasExternalSourceUrl(submission)) {
    return { kind: "own" };
  }
  const page = crawlableRecipePage(submission.sourceUrl);
  return page ? { kind: "approved_link", page } : { kind: "external" };
}
