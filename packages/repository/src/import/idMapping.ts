// Deterministisk fixture-id → UUID-mapping for dev-seedene (ADR 0025/0049).
//
// Produksjonsskjemaet bruker `uuid`-kolonner, mens fixtures har lesbare id-er
// («ing-mvt-gulrot», «recipe-eggerore-gulrot»). Mapperen gir hver fixture-id en stabil UUIDv5,
// slik at re-kjøringer upserter de samme radene (idempotens) og app-laget kan regne ut
// lagrings-id-en for en fixture-id uten databaseoppslag.
//
// Modulen er bevisst fri for tunge avhengigheter (kun node:crypto + domain), slik at den kan
// eksporteres fra pakkens index uten å trekke inn seed-fixturene (devDependencies).

import { createHash } from "node:crypto";
import { isUuid } from "@etisk-mat/domain";

/** Funksjon som mapper en (fixture-)id til en lagrings-id. */
export type IdMapper = (id: string) => string;

/** Identitets-mapper: behold id-ene (brukbar for in-memory der UUID ikke kreves). */
export const identityIdMapper: IdMapper = (id) => id;

// Fast namespace for deterministisk UUIDv5. Verdien er vilkårlig, men STABIL og DELT på tvers av
// dev-seedene (Matvaretabellen-importen og eksempeloppskriftene): samme fixture-id gir ALLTID samme
// UUID, også når én seed refererer rader en annen seed skrev (f.eks. demo-oppskriftens
// `ing-mvt-*`-linjer). Endres verdien, mister allerede-seedede dev-data koblingen sin
// (re-kjøring ville duplisert i stedet for å oppdatere).
export const DEV_SEED_UUID_NAMESPACE = "6f3b6c2e-1a2b-4c3d-8e4f-5a6b7c8d9e0f";

function uuidToBytes(uuid: string): Buffer {
  return Buffer.from(uuid.replace(/-/g, ""), "hex");
}

function bytesToUuid(bytes: Buffer): string {
  const hex = bytes.toString("hex");
  return (
    `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-` +
    `${hex.slice(16, 20)}-${hex.slice(20, 32)}`
  );
}

/** RFC 4122 v5 (SHA-1 over namespace + navn). Deterministisk og stabil. */
function uuidV5(name: string, namespace: string): string {
  const hash = createHash("sha1")
    .update(Buffer.concat([uuidToBytes(namespace), Buffer.from(name, "utf8")]))
    .digest();
  const bytes = hash.subarray(0, 16);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50; // versjon 5
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80; // RFC 4122-variant
  return bytesToUuid(bytes);
}

/**
 * Deterministisk fixture-id → UUIDv5-mapper. Allerede gyldige UUID-er beholdes uendret. Cacher per
 * instans (og er stabil på tvers av instanser pga. fast namespace).
 */
export function createFixtureIdToUuidMapper(namespace = DEV_SEED_UUID_NAMESPACE): IdMapper {
  const cache = new Map<string, string>();
  return (id) => {
    if (isUuid(id)) return id;
    const cached = cache.get(id);
    if (cached !== undefined) return cached;
    const mapped = uuidV5(id, namespace);
    cache.set(id, mapped);
    return mapped;
  };
}
