import { z } from "zod";
import type { ActionDefinition, ActionResult } from "./actions";

/**
 * `test_image_upload`: et avgrenset forsøk som viser om ChatGPT kan overføre en bildefil hit uten manuell
 * filhåndtering (docs/architecture/chatgpt-bildeoverforing.md). Bildet hentes, kontrolleres og forkastes.
 *
 * ChatGPT leverer filer til feltene som er listet i `_meta["openai/fileParams"]`, som et objekt med en
 * midlertidig nedlastingsadresse. Adressen gir tilgang til fila, så den skal aldri logges eller sendes
 * tilbake; bare vertsnavnet er med i svarene.
 */

/** Det serveren fant i bildebytene den selv lastet ned. */
export interface ReceivedImage {
  mimeType: "image/png" | "image/jpeg" | "image/webp";
  width: number;
  height: number;
  sizeBytes: number;
  /** SHA-256 (hex) av bytene slik de ble mottatt, før annen behandling. */
  sha256: string;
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
} as const;

export type ImageRejectionCode = keyof typeof REJECTION_MESSAGES;

/** Trygge opplysninger om forsøket: aldri adressen, bare vertsnavn, status og grenser. */
export type ImageTransferDetails = Record<string, string | number | boolean | null>;

export type ImageTransferOutcome =
  | { ok: true; image: ReceivedImage; host: string }
  | { ok: false; code: ImageRejectionCode; details: ImageTransferDetails };

/** Henter og kontrollerer en fil ChatGPT har levert. Lagrer ingenting. */
export interface ImageTransferPort {
  receive(downloadUrl: string): Promise<ImageTransferOutcome>;
}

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

const Sha256 = z.string().regex(/^[0-9a-f]{64}$/i);

const Input = z
  .object({
    file: ChatGptFile.describe("Bildefila som skal overføres (PNG, JPEG eller WebP)."),
    referenceId: z
      .string()
      .min(1)
      .max(80)
      .optional()
      .describe("Valgfri id for motivet, f.eks. brokkoli. Kommer uendret tilbake i kvitteringen."),
    expectedSha256: Sha256.optional().describe(
      "Valgfri SHA-256 (64 hex-tegn) regnet ut av den lokale fila. Utelat feltet hvis du ikke har regnet den ut.",
    ),
  })
  .strict();

const Receipt = z.object({
  success: z.literal(true),
  referenceId: z.string().nullable(),
  mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]),
  width: z.number().int(),
  height: z.number().int(),
  sizeBytes: z.number().int(),
  sha256: z.string(),
  sha256Matches: z
    .boolean()
    .nullable()
    .describe("Om kontrollsummen er lik expectedSha256. null når den ikke var oppgitt."),
  declaredMimeType: z.string().nullable().describe("Filtypen ChatGPT oppga, til sammenligning."),
  sourceHost: z.string().nullable().describe("Verten fila ble hentet fra."),
  stored: z.literal(false).describe("Bildet er forkastet etter kontrollen."),
});

/** Loggen får kvitteringen eller avvisningen, så et forsøk kan etterprøves uten å stole på gjengivelsen. */
function auditDetail(result: ActionResult): Record<string, unknown> {
  return (result.ok ? result.data : result.details) as Record<string, unknown>;
}

export const imageUploadTestAction: ActionDefinition<typeof Input> = {
  name: "test_image_upload",
  description:
    "Tester overføring av én bildefil fra ChatGPT til Etisk mat. Bruk verktøyet når brukeren ber om å sende et vedlagt, tidligere generert eller nettopp generert bilde til testverktøyet. Send selve fila i file, ett bilde per kall, og motivets id i referenceId. Kvitteringen viser format, størrelse og SHA-256 av bytene serveren mottok. Bildet lagres ikke og kobles ikke til noe innhold. Gjengi aldri bildet som base64 eller tekst.",
  roles: ["bilder"],
  input: Input,
  mcp: {
    title: "Test bildeoverføring",
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    output: Receipt,
    meta: { "openai/fileParams": ["file"] },
  },
  auditDetail,
  handler: async (ports, _caller, input) => {
    const referenceId = input.referenceId ?? null;
    if (!ports.imageTransfer) {
      return {
        ok: false,
        code: "unavailable",
        message: "Bildeoverføring er ikke tilgjengelig her.",
        details: { referenceId },
      };
    }
    const outcome = await ports.imageTransfer.receive(input.file.download_url);
    const declaredMimeType = input.file.mime_type ?? null;
    if (!outcome.ok) {
      return {
        ok: false,
        code: outcome.code,
        message: REJECTION_MESSAGES[outcome.code],
        details: { ...outcome.details, referenceId, declaredMimeType },
      };
    }
    const receipt: z.infer<typeof Receipt> = {
      success: true,
      referenceId,
      ...outcome.image,
      sha256Matches: input.expectedSha256
        ? input.expectedSha256.toLowerCase() === outcome.image.sha256
        : null,
      declaredMimeType,
      sourceHost: outcome.host,
      stored: false,
    };
    return { ok: true, data: receipt };
  },
};
