/**
 * Deterministisk innholds-«fingeravtrykk» for sporing/reproduserbarhet (inputHash/outputHash på
 * ProvenanceRun). FNV-1a (32-bit), ingen krypto-avhengighet.
 *
 * IKKE for sikkerhet/integritet – kun et stabilt, kort kjennetegn på at to inn-/utdata er like.
 */
export function contentHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}
