import { z } from "zod";
import { Confidence } from "./common";
import { SourceDimension } from "./source";

/**
 * Kildesøk-agenten finner KANDIDAT-kilder (oppskrifter eller fagkilder) for et søk. Den får IKKE
 * bestemme selv hvilke domener som er akseptable: agenten foreslår kun kandidater, og en
 * DETERMINISTISK allowlist-sjekk (`enforceSourceAllowlist`) avgjør hva som faktisk slipper gjennom.
 * Slik håndheves prinsippet «ingen fri crawling» – kun godkjente kilder kan brukes videre.
 */

/** En kandidatkilde foreslått av kildesøk-agenten. */
export const SourceCandidate = z.object({
  url: z.string().url(),
  title: z.string().min(1),
  /** Hvilken dimensjon kandidaten antas relevant for. */
  dimension: SourceDimension,
  /** Kort begrunnelse for hvorfor kandidaten er relevant (norsk bokmål). */
  rationale: z.string().min(1),
  /** Agentens confidence for at kandidaten er relevant og pålitelig. */
  confidence: Confidence,
});
export type SourceCandidate = z.infer<typeof SourceCandidate>;

/** Resultatet fra kildesøk-agenten: et søk og kandidatene den foreslo. */
export const SourceSearchResult = z.object({
  query: z.string().min(1),
  candidates: z.array(SourceCandidate).default([]),
});
export type SourceSearchResult = z.infer<typeof SourceSearchResult>;

/** En oppføring i allowlisten: et godkjent domene og hvilke dimensjoner det er godkjent for. */
export interface SourceAllowlistEntry {
  /** Vertsdomene uten skjema/sti, f.eks. "matvaretabellen.no". Subdomener godtas. */
  domain: string;
  /** Dimensjoner domenet er godkjent for. Tom liste betyr godkjent for alle dimensjoner. */
  dimensions?: SourceDimension[];
}

/** Utfallet av en allowlist-sjekk: godkjente kandidater og avviste med grunn. */
export interface SourceAllowlistVerdict {
  approved: SourceCandidate[];
  rejected: { candidate: SourceCandidate; reason: string }[];
}

/** Normaliserer et vertsnavn: små bokstaver og uten ledende "www.". */
function normalizeHost(host: string): string {
  const lower = host.toLowerCase();
  return lower.startsWith("www.") ? lower.slice(4) : lower;
}

/** Sant hvis `host` er `domain` eller et subdomene av `domain`. */
function hostMatchesDomain(host: string, domain: string): boolean {
  const h = normalizeHost(host);
  const d = normalizeHost(domain);
  return h === d || h.endsWith(`.${d}`);
}

/**
 * Deterministisk allowlist-sjekk. Agentens kandidater filtreres mot godkjente domener:
 * en kandidat godkjennes kun hvis vertsdomenet matcher en allowlist-oppføring OG dimensjonen er
 * tillatt for det domenet. Alt annet avvises med en forklaring. Agenten kan ikke utvide allowlisten.
 */
export function enforceSourceAllowlist(
  candidates: SourceCandidate[],
  allowlist: SourceAllowlistEntry[],
): SourceAllowlistVerdict {
  const approved: SourceCandidate[] = [];
  const rejected: { candidate: SourceCandidate; reason: string }[] = [];

  for (const candidate of candidates) {
    let host: string;
    try {
      host = new URL(candidate.url).hostname;
    } catch {
      rejected.push({ candidate, reason: "Ugyldig URL." });
      continue;
    }

    // Vurder ALLE oppføringer som matcher vertsdomenet, ikke bare den første: med overlappende
    // oppføringer (f.eks. samme domene fra flere kilderegister-rader) skal kandidaten godkjennes hvis
    // NOEN matchende oppføring tillater dimensjonen. Ellers blir dommen avhengig av rekkefølgen.
    const matching = allowlist.filter((e) => hostMatchesDomain(host, e.domain));
    if (matching.length === 0) {
      rejected.push({
        candidate,
        reason: `Domenet ${normalizeHost(host)} er ikke på allowlisten.`,
      });
      continue;
    }

    const dimensionAllowed = matching.some(
      (e) =>
        e.dimensions === undefined ||
        e.dimensions.length === 0 ||
        e.dimensions.includes(candidate.dimension),
    );
    if (!dimensionAllowed) {
      rejected.push({
        candidate,
        reason: `Domenet ${normalizeHost(host)} er ikke godkjent for dimensjonen '${candidate.dimension}'.`,
      });
      continue;
    }

    approved.push(candidate);
  }

  return { approved, rejected };
}
