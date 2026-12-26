import { z } from "zod";
import { Id, IsoDateTime, isHttpUrl } from "./common";

/**
 * Admin-innsendt oppskriftskandidat – pipeline-innboksen (ADR 0110, fase 1 av visjonen i
 * `docs/architecture/pipeline-admin-vision.md`).
 *
 * Admin limer inn/skriver en oppskrift i fritekst på admin-flaten; innsendingen lagres som en rad i
 * Supabase (`recipe_submissions`) – IKKE som en runtime-fil (Vercel-FS er read-only) og IKKE ved
 * JSON-redigering. Dette er «innboksen» i mønsteret «filer/Supabase som innboks, Supabase som fasit»:
 * en ubehandlet kandidat med provenance, klar til at pipelinen plukker den opp (egen, senere fase).
 *
 * Rå tekst gjengis uendret; ingen tolkning skjer her (det er pipelinens ekstraksjons-/standardiserings-
 * steg). Kun strukturerte metadata + status.
 */

/** Innboks-status for en admin-innsendt kandidat (atskilt fra `RecipeCandidateStatus` i fil-pipelinen). */
export const RecipeSubmissionStatus = z.enum([
  "inbox", // nettopp innsendt, venter på at pipelinen plukker den opp
  "queued", // overlevert til pipelinen (et senere steg kobler intaket på)
  "discarded", // forkastet av admin før behandling
]);
export type RecipeSubmissionStatus = z.infer<typeof RecipeSubmissionStatus>;

export const RecipeSubmission = z.object({
  /** Intern id (UUID i produksjon). */
  id: Id,
  /** Rå oppskriftstekst, gjengitt uendret. Øvre grense hindrer utilsiktet enorme innsendinger. */
  rawText: z
    .string()
    .min(1, "Oppskriftsteksten kan ikke være tom.")
    .max(100_000, "Oppskriftsteksten er for lang."),
  /** Kilde-/oppskriftstittel hvis admin oppgir den. */
  sourceTitle: z.string().min(1).max(500).optional(),
  /** Kilde-URL hvis admin oppgir den. KUN http(s) (ingen javascript:/data:-skjema – rendres som lenke). */
  sourceUrl: z
    .string()
    .url("Kilde-URL må være en gyldig URL.")
    .refine((value) => isHttpUrl(value), "Kilde-URL må være en http(s)-adresse.")
    .optional(),
  /** Hvem som sendte inn (admin-id/e-post). Valgfri mens admin-auth ikke alltid er på. */
  submittedBy: z.string().min(1).max(320).optional(),
  /** Fritt admin-notat. */
  note: z.string().min(1).max(5_000).optional(),
  /** Innboks-status. */
  status: RecipeSubmissionStatus.default("inbox"),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type RecipeSubmission = z.infer<typeof RecipeSubmission>;

/** Feltene admin-skjemaet samler inn (id/tidsstempler/status settes server-side). */
export interface NewRecipeSubmissionInput {
  rawText: string;
  sourceTitle?: string;
  sourceUrl?: string;
  submittedBy?: string;
  note?: string;
}

export interface BuildRecipeSubmissionContext {
  /** Server-generert id (UUID). Aldri fra klienten. */
  id: string;
  /** Tidspunkt (ISO). */
  now: string;
}

/**
 * Bygger en validert {@link RecipeSubmission} fra admin-skjemaets felter. Tomme/whitespace-only
 * valgfrie felter utelates (blir `undefined`, ikke tomme strenger). En innsending kan være bare en
 * lenke, i lenkefeltet eller limt inn som tekst; da er lenken også råteksten. Kaster (via Zod) hvis rå tekst er
 * tom eller URL ugyldig. Id og tidsstempler settes server-side.
 */
export function buildRecipeSubmission(
  input: NewRecipeSubmissionInput,
  ctx: BuildRecipeSubmissionContext,
): RecipeSubmission {
  const trimmedOrUndefined = (value: string | undefined): string | undefined => {
    const trimmed = value?.trim();
    return trimmed !== undefined && trimmed.length > 0 ? trimmed : undefined;
  };
  const pasted = input.rawText.trim();
  const sourceUrl =
    trimmedOrUndefined(input.sourceUrl) ??
    (!/\s/.test(pasted) && isHttpUrl(pasted) ? pasted : undefined);
  return RecipeSubmission.parse({
    id: ctx.id,
    rawText: pasted || (sourceUrl ?? ""),
    sourceTitle: trimmedOrUndefined(input.sourceTitle),
    sourceUrl,
    submittedBy: trimmedOrUndefined(input.submittedBy),
    note: trimmedOrUndefined(input.note),
    status: "inbox",
    createdAt: ctx.now,
    updatedAt: ctx.now,
  });
}

/** Verten admin-kilden (`src-admin-manual-entry`) ligger på – manuelle innsendinger må være «på huset». */
export const ADMIN_HOST = "etiskmat.no";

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
export function hasExternalSourceUrl(submission: Pick<RecipeSubmission, "sourceUrl">): boolean {
  if (submission.sourceUrl === undefined) return false;
  const host = comparableHost(submission.sourceUrl);
  return host !== undefined && host !== ADMIN_HOST;
}

/** Innsendings-id-en en pipeline-kandidat kom fra (kandidatens `sourceUrl`), eller `null`. */
export function submissionIdFromSourceUrl(sourceUrl: string): string | null {
  const prefix = submissionSourceUrl("");
  return sourceUrl.startsWith(prefix) && sourceUrl.length > prefix.length
    ? sourceUrl.slice(prefix.length)
    : null;
}
