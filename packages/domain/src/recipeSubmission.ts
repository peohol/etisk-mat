import { z } from "zod";
import { Id, IsoDateTime } from "./common";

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

/** Sant kun for http(s)-URL-er – avviser javascript:/data:/file: o.l. som rendres som lenke. */
function isHttpUrl(value: string): boolean {
  try {
    const protocol = new URL(value).protocol;
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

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
  /** Rå oppskriftstekst, gjengitt uendret. */
  rawText: z.string().min(1, "Oppskriftsteksten kan ikke være tom."),
  /** Kilde-/oppskriftstittel hvis admin oppgir den. */
  sourceTitle: z.string().min(1).optional(),
  /** Kilde-URL hvis admin oppgir den. KUN http(s) (ingen javascript:/data:-skjema – rendres som lenke). */
  sourceUrl: z
    .string()
    .url("Kilde-URL må være en gyldig URL.")
    .refine((value) => isHttpUrl(value), "Kilde-URL må være en http(s)-adresse.")
    .optional(),
  /** Hvem som sendte inn (admin-id/e-post). Valgfri mens admin-auth ikke alltid er på. */
  submittedBy: z.string().min(1).optional(),
  /** Fritt admin-notat. */
  note: z.string().min(1).optional(),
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
 * valgfrie felter utelates (blir `undefined`, ikke tomme strenger). Kaster (via Zod) hvis rå tekst er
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
  return RecipeSubmission.parse({
    id: ctx.id,
    rawText: input.rawText.trim(),
    sourceTitle: trimmedOrUndefined(input.sourceTitle),
    sourceUrl: trimmedOrUndefined(input.sourceUrl),
    submittedBy: trimmedOrUndefined(input.submittedBy),
    note: trimmedOrUndefined(input.note),
    status: "inbox",
    createdAt: ctx.now,
    updatedAt: ctx.now,
  });
}
