import { z } from "zod";
import {
  EntityImageCandidateStatus,
  EntityImageType,
  ImageAltText,
  type EntityImageCandidate,
} from "@etisk-mat/domain";
import type { ActionDefinition, ActionResult } from "./actions";
import type { Caller } from "./ports";

/**
 * Bildeverktøyene for ChatGPT (#812, docs/architecture/chatgpt-bildeoverforing.md): se hva som mangler bilde,
 * hente bestillingen for et motiv, og sende inn bildet som et privat forslag. Godkjenning finnes bevisst ikke
 * her; den gjør repo-eier i admin.
 *
 * ChatGPT leverer filer til feltene som er listet i `_meta["openai/fileParams"]`, som et objekt med en
 * midlertidig nedlastingsadresse. Adressen gir tilgang til fila, så den skal aldri logges eller sendes
 * tilbake; bare vertsnavnet er med i svarene.
 */

/** Oppskriften eller ingrediensen et bilde hører til. */
export interface ImageSubject {
  id: string;
  type: EntityImageType;
  name: string;
  hasImage: boolean;
  pendingCandidates: number;
}

export interface ImageBrief {
  id: string;
  type: EntityImageType;
  name: string;
  /** Bestillingen til bildegeneratoren, med de felles stilreglene. */
  prompt: string;
  /** Hvorfor tidligere forslag til motivet ble avslått, nyeste først. */
  previousRejections: string[];
}

const REJECTION_MESSAGES = {
  invalid_file_reference:
    "Filreferansen har ingen gyldig nedlastingsadresse. Send selve bildefila i feltet file, ikke en filsti, en id eller en beskrivelse.",
  host_not_allowed:
    "Nedlastingsadressen peker ikke til en godkjent filvert hos OpenAI. Verktøyet henter bare filer ChatGPT selv leverer.",
  file_unavailable: "Fila er utløpt eller utilgjengelig. Send bildet på nytt.",
  download_failed: "Nedlastingen feilet. Prøv igjen.",
  download_timeout: "Nedlastingen tok for lang tid. Prøv igjen.",
  file_too_large: "Fila er større enn grensen.",
  not_an_image: "Innholdet er ikke et gyldig PNG-, JPEG- eller WebP-bilde.",
  image_too_large: "Bildet har flere piksler enn grensen.",
  image_too_small: "Bildet er for lite. Lag det i liggende format 3:2, helst 1536 × 1024.",
  checksum_mismatch:
    "Fila serveren mottok, er ikke den kontrollsummen gjelder. Kontroller at riktig fil er lagt ved, og send på nytt.",
  unknown_id: "Fant ikke motivet. Bruk en id fra list_missing_images.",
  image_exists:
    "Motivet har alt et bilde. Send inn med replaceExisting: true bare hvis brukeren uttrykkelig vil bytte det.",
  too_many_pending:
    "For mange forslag venter på godkjenning. Be brukeren gå gjennom dem i Etisk mat først.",
  storage_failed: "Klarte ikke å lagre bildet. Prøv igjen.",
} as const;

export type ImageRejectionCode = keyof typeof REJECTION_MESSAGES;

/** Trygge opplysninger om forsøket: aldri adressen, bare vertsnavn, status og grenser. */
export type ImageRejectionDetails = Record<string, string | number | boolean | null>;

export interface ImageRejection {
  ok: false;
  code: ImageRejectionCode;
  details: ImageRejectionDetails;
}

export interface ImageSubmission {
  downloadUrl: string;
  entityId: string;
  altText: string;
  expectedSha256?: string;
  replaceExisting: boolean;
}

export interface SubmittedImage {
  candidateId: string;
  /** Det samme bildet ventet alt på godkjenning; ingenting nytt er lagret. */
  alreadyReceived: boolean;
  subject: Pick<ImageSubject, "id" | "type" | "name">;
  /** Det lagrede bildet, etter beskjæring og komprimering. */
  width: number;
  height: number;
  /** Fila slik den kom. */
  received: { mimeType: string; sizeBytes: number; sha256: string; host: string };
}

export type ImageSubmissionOutcome = { ok: true; value: SubmittedImage } | ImageRejection;

export interface ImagePort {
  /** Motivene som mangler bilde og ikke har et forslag som venter. Med `query`: treff på navn, også med bilde. */
  subjects(filter: {
    type?: EntityImageType;
    query?: string;
    limit: number;
  }): Promise<{ total: number; items: ImageSubject[] }>;
  /** Bestillinger for de kjente id-ene, i samme rekkefølge. Ukjente id-er er utelatt. */
  briefs(ids: string[]): Promise<ImageBrief[]>;
  submit(caller: Caller, submission: ImageSubmission): Promise<ImageSubmissionOutcome>;
  candidates(filter: {
    status: EntityImageCandidateStatus;
    limit: number;
  }): Promise<Array<EntityImageCandidate & { name: string }>>;
}

const ROLES = ["bilder"] as const;
const READ = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const Subject = { id: z.string(), type: EntityImageType, name: z.string() };

const UNAVAILABLE: ActionResult = {
  ok: false,
  code: "unavailable",
  message: "Bildeverktøyene er ikke tilgjengelige her.",
};

const MissingInput = z
  .object({
    type: EntityImageType.optional().describe(
      "ingredient eller recipe. Utelat for begge; oppskriftene kommer da først.",
    ),
    query: z
      .string()
      .min(2)
      .max(80)
      .optional()
      .describe("Finn ett bestemt motiv på navn, også om det alt har bilde."),
    limit: z.number().int().min(1).max(50).default(10),
  })
  .strict();

export const listMissingImagesAction: ActionDefinition<typeof MissingInput> = {
  name: "list_missing_images",
  description:
    "Viser oppskrifter og ingredienser i Etisk mat som mangler bilde, de mest brukte først. Motiver med et forslag som venter på godkjenning, er utelatt, så et nytt kall gir de neste. Bruk id-en herfra i get_image_brief og submit_image.",
  roles: ROLES,
  input: MissingInput,
  mcp: {
    title: "Hva mangler bilde?",
    annotations: READ,
    output: z.object({
      total: z.number().int().describe("Antall treff i alt, ikke bare de viste."),
      items: z.array(
        z.object({
          ...Subject,
          hasImage: z.boolean(),
          pendingCandidates: z.number().int(),
        }),
      ),
    }),
  },
  handler: async (ports, _caller, input) =>
    ports.images ? { ok: true, data: await ports.images.subjects(input) } : UNAVAILABLE,
};

const BriefInput = z.object({ ids: z.array(z.string().min(1).max(200)).min(1).max(20) }).strict();

export const getImageBriefAction: ActionDefinition<typeof BriefInput> = {
  name: "get_image_brief",
  description:
    "Henter bestillingen for ett eller flere motiver: hva bildet skal vise, felles stil og format, og hvorfor tidligere forslag ble avslått. Hent den før du lager bildene. Brukerens egne instrukser om stil går foran.",
  roles: ROLES,
  input: BriefInput,
  mcp: {
    title: "Hent bildebestilling",
    annotations: READ,
    output: z.object({
      briefs: z.array(
        z.object({ ...Subject, prompt: z.string(), previousRejections: z.array(z.string()) }),
      ),
      unknownIds: z.array(z.string()),
    }),
  },
  handler: async (ports, _caller, { ids }) => {
    if (!ports.images) return UNAVAILABLE;
    const briefs = await ports.images.briefs(ids);
    const known = new Set(briefs.map((brief) => brief.id));
    return { ok: true, data: { briefs, unknownIds: ids.filter((id) => !known.has(id)) } };
  },
};

/**
 * Filobjektet slik OpenAI dokumenterer det. Alle fire feltene må stå i skjemaet, og bare de to første være
 * påkrevd, ellers avviser ChatGPT verktøyet. Ukjente felt ignoreres, siden plattformen fyller ut objektet.
 */
const ChatGptFile = z.object({
  download_url: z.string(),
  file_id: z.string(),
  mime_type: z.string().optional(),
  file_name: z.string().optional(),
});

const SubmitInput = z
  .object({
    file: ChatGptFile.describe("Bildefila (PNG, JPEG eller WebP)."),
    id: z.string().min(1).max(200).describe("Motivets id fra list_missing_images."),
    altText: ImageAltText.describe(
      "Kort beskrivelse på norsk av det bildet faktisk viser, for blinde og svaksynte. F.eks. «Hel og delt aubergine på en trefjøl.»",
    ),
    expectedSha256: z
      .string()
      .regex(/^[0-9a-f]{64}$/i)
      .optional()
      .describe(
        "SHA-256 regnet ut av den lokale fila. Bildet avvises hvis summen ikke stemmer. Utelat feltet hvis du ikke har regnet den ut.",
      ),
    replaceExisting: z
      .boolean()
      .default(false)
      .describe("true bare når brukeren uttrykkelig vil bytte et bilde som alt er i bruk."),
  })
  .strict();

const Receipt = z.object({
  success: z.literal(true),
  candidateId: z.string(),
  ...Subject,
  status: z
    .literal("pending")
    .describe("Bildet venter på godkjenning og vises ikke for noen ennå."),
  alreadyReceived: z.boolean().describe("true når det samme bildet alt ventet på godkjenning."),
  width: z.number().int(),
  height: z.number().int(),
  receivedBytes: z.number().int(),
  receivedMimeType: z.string(),
  sha256: z.string().describe("Kontrollsummen av fila slik serveren mottok den."),
  sha256Matches: z.boolean().nullable().describe("null når expectedSha256 ikke var oppgitt."),
  sourceHost: z.string(),
});

/** Loggen får kvitteringen eller avvisningen, så et forsøk kan etterprøves uten å stole på gjengivelsen. */
function auditDetail(result: ActionResult): Record<string, unknown> {
  return (result.ok ? result.data : (result.details ?? {})) as Record<string, unknown>;
}

export const submitImageAction: ActionDefinition<typeof SubmitInput> = {
  name: "submit_image",
  description:
    "Sender inn ett bilde som forslag til en oppskrift eller ingrediens. Send selve fila i file, ett bilde per kall, og motivets id i id. Bildet lagres privat og vises først når brukeren har godkjent det i Etisk mat. Gjengi aldri bildet som base64 eller tekst.",
  roles: ROLES,
  input: SubmitInput,
  mcp: {
    title: "Send inn bildeforslag",
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    output: Receipt,
    meta: { "openai/fileParams": ["file"] },
  },
  auditDetail,
  handler: async (ports, caller, input) => {
    if (!ports.images) return UNAVAILABLE;
    const outcome = await ports.images.submit(caller, {
      downloadUrl: input.file.download_url,
      entityId: input.id,
      altText: input.altText,
      replaceExisting: input.replaceExisting,
      ...(input.expectedSha256 ? { expectedSha256: input.expectedSha256.toLowerCase() } : {}),
    });
    if (!outcome.ok) {
      return {
        ok: false,
        code: outcome.code,
        message: REJECTION_MESSAGES[outcome.code],
        details: { ...outcome.details, id: input.id },
      };
    }
    const { candidateId, alreadyReceived, subject, width, height, received } = outcome.value;
    const receipt: z.infer<typeof Receipt> = {
      success: true,
      candidateId,
      id: subject.id,
      type: subject.type,
      name: subject.name,
      status: "pending",
      alreadyReceived,
      width,
      height,
      receivedBytes: received.sizeBytes,
      receivedMimeType: received.mimeType,
      sha256: received.sha256,
      sha256Matches: input.expectedSha256 ? true : null,
      sourceHost: received.host,
    };
    return { ok: true, data: receipt };
  },
};

const CandidatesInput = z
  .object({
    status: EntityImageCandidateStatus.default("pending"),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();

export const listImageCandidatesAction: ActionDefinition<typeof CandidatesInput> = {
  name: "list_image_candidates",
  description:
    "Viser bildeforslagene som venter på godkjenning, eller de som er godkjent eller avslått, nyeste først. Avslåtte har brukerens begrunnelse når den er oppgitt.",
  roles: ROLES,
  input: CandidatesInput,
  mcp: {
    title: "Se bildeforslag",
    annotations: READ,
    output: z.object({
      items: z.array(
        z.object({
          candidateId: z.string(),
          ...Subject,
          status: EntityImageCandidateStatus,
          altText: z.string(),
          submittedAt: z.string(),
          decisionNote: z.string().nullable(),
        }),
      ),
    }),
  },
  handler: async (ports, _caller, input) => {
    if (!ports.images) return UNAVAILABLE;
    const candidates = await ports.images.candidates(input);
    return {
      ok: true,
      data: {
        items: candidates.map((candidate) => ({
          candidateId: candidate.id,
          id: candidate.entityId,
          type: candidate.entityType,
          name: candidate.name,
          status: candidate.status,
          altText: candidate.altText,
          submittedAt: candidate.submittedAt,
          decisionNote: candidate.decisionNote,
        })),
      },
    };
  },
};
