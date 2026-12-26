import "server-only";
import { createHash } from "node:crypto";
import sharp from "sharp";
import type { ImageTransferOutcome, ImageTransferPort, ReceivedImage } from "@etisk-mat/agent-api";
import { sniffImageMimeType } from "@/lib/image-format";

/**
 * Henter en bildefil ChatGPT har levert til et MCP-verktøy, og kontrollerer bytene. Ingenting lagres: fila
 * finnes bare i minnet så lenge kallet varer (docs/architecture/chatgpt-bildeoverforing.md).
 *
 * Adressen kommer fra verktøykallet og er derfor ikke til å stole på. Serveren henter bare fra vertene under,
 * over https på standardporten, og hver omdirigering kontrolleres på nytt. Domenene styres av OpenAI, så en
 * utenforstående kan ikke peke dem mot interne tjenester. OpenAI dokumenterer ingen fast filvert; kommer
 * filene fra en ny, avvises de med `host_not_allowed` og vertsnavnet, så lista kan utvides bevisst.
 */
const ALLOWED_HOSTS = ["chatgpt.com"];
const ALLOWED_HOST_SUFFIXES = [".oaiusercontent.com"];

const DEFAULT_LIMITS = {
  /** ChatGPTs PNG-er er typisk 2–3 MB i 1536 × 1024; grensen gir rom for større formater. */
  maxBytes: 20 * 1024 * 1024,
  maxPixels: 40_000_000,
  timeoutMs: 20_000,
  maxRedirects: 3,
};
export type ImageTransferLimits = typeof DEFAULT_LIMITS;

const UNAVAILABLE_STATUSES = new Set([401, 403, 404, 410]);
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

type Rejection = Extract<ImageTransferOutcome, { ok: false }>;

const reject = (code: Rejection["code"], details: Rejection["details"] = {}): Rejection => ({
  ok: false,
  code,
  details,
});

/** Godkjent adresse, eller hvorfor den er avvist. Bare vertsnavnet gjengis, aldri resten av adressen. */
export function checkDownloadUrl(raw: string, base?: URL): URL | Rejection {
  let url: URL;
  try {
    url = new URL(raw, base);
  } catch {
    return reject("invalid_file_reference");
  }
  if (url.protocol !== "https:") {
    return reject("invalid_file_reference", { scheme: url.protocol.slice(0, 20) });
  }
  const host = url.hostname;
  const allowed =
    ALLOWED_HOSTS.includes(host) || ALLOWED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
  if (!allowed || url.port !== "" || url.username !== "" || url.password !== "") {
    return reject("host_not_allowed", { host });
  }
  return url;
}

async function readCapped(response: Response, maxBytes: number): Promise<Buffer | null> {
  if (Number(response.headers.get("content-length") ?? 0) > maxBytes) {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks, size);
}

async function download(
  rawUrl: string,
  fetchFile: typeof fetch,
  limits: ImageTransferLimits,
): Promise<{ bytes: Buffer; host: string } | Rejection> {
  let checked = checkDownloadUrl(rawUrl);
  const signal = AbortSignal.timeout(limits.timeoutMs);
  let host: string | null = null;
  try {
    for (let hop = 0; hop <= limits.maxRedirects; hop += 1) {
      if (!(checked instanceof URL)) return checked;
      host = checked.hostname;
      const response = await fetchFile(checked, { redirect: "manual", cache: "no-store", signal });
      if (REDIRECT_STATUSES.has(response.status)) {
        await response.body?.cancel();
        const location = response.headers.get("location");
        if (!location) return reject("download_failed", { host, httpStatus: response.status });
        checked = checkDownloadUrl(location, checked);
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel();
        return reject(
          UNAVAILABLE_STATUSES.has(response.status) ? "file_unavailable" : "download_failed",
          { host, httpStatus: response.status },
        );
      }
      const bytes = await readCapped(response, limits.maxBytes);
      return bytes
        ? { bytes, host }
        : reject("file_too_large", { host, maxBytes: limits.maxBytes });
    }
    return reject("download_failed", { host, tooManyRedirects: true });
  } catch {
    // Feilteksten kan inneholde adressen, så den tas ikke med.
    return reject(signal.aborted ? "download_timeout" : "download_failed", { host });
  }
}

/** Kontrollsum av bytene slik de kom, og full dekoding, så en avkuttet eller ødelagt fil ikke godtas. */
export async function inspectImage(
  bytes: Buffer,
  maxPixels = DEFAULT_LIMITS.maxPixels,
): Promise<{ ok: true; image: ReceivedImage } | Rejection> {
  const sizeBytes = bytes.byteLength;
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const mimeType = sniffImageMimeType(bytes);
  if (!mimeType) return reject("not_an_image", { sizeBytes });
  try {
    const { width, height } = await sharp(bytes, { limitInputPixels: false }).metadata();
    if (width * height > maxPixels) {
      return reject("image_too_large", { width, height, maxPixels });
    }
    await sharp(bytes, { limitInputPixels: maxPixels }).stats();
    return { ok: true, image: { mimeType, width, height, sizeBytes, sha256 } };
  } catch {
    return reject("not_an_image", { sizeBytes });
  }
}

export function createChatGptImageTransferPort(
  fetchFile: typeof fetch = fetch,
  overrides: Partial<ImageTransferLimits> = {},
): ImageTransferPort {
  const limits = { ...DEFAULT_LIMITS, ...overrides };
  return {
    receive: async (downloadUrl) => {
      const file = await download(downloadUrl, fetchFile, limits);
      if (!("bytes" in file)) return file;
      const outcome = await inspectImage(file.bytes, limits.maxPixels);
      return outcome.ok
        ? { ...outcome, host: file.host }
        : reject(outcome.code, { ...outcome.details, host: file.host });
    },
  };
}
