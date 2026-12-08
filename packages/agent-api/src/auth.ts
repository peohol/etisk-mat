import { createHash, randomBytes } from "node:crypto";

/** Prefiks gjør nøkler gjenkjennelige i logger/hemmelighetsskannere. */
const KEY_PREFIX = "emk_";

/** SHA-256 (hex) av en agentnøkkel. Det er bare hashen som lagres i databasen. */
export function hashAgentKey(key: string): string {
  return createHash("sha256").update(key, "utf8").digest("hex");
}

/** Ny tilfeldig agentnøkkel (256 bit). Vises én gang ved utstedelse og lagres aldri i klartekst. */
export function generateAgentKey(): string {
  return `${KEY_PREFIX}${randomBytes(32).toString("base64url")}`;
}

/** Henter nøkkelen fra `Authorization: Bearer <nøkkel>`. Tom/ugyldig → null. */
export function parseBearer(header: string | null | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  const key = match?.[1];
  if (!key || key.length < 20 || key.length > 200) return null;
  return key;
}
