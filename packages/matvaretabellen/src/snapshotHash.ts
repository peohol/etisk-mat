import { createHash } from "node:crypto";

/**
 * Deterministisk, reproduserbar hashing av snapshot-rader.
 *
 * `canonicalJson` serialiserer en verdi med REKURSIVT alfabetisk sorterte objektnøkler (arrayer
 * beholdes i gitt rekkefølge). Det gjør hashen uavhengig av nøkkelrekkefølge i den lagrede JSON-en,
 * slik at den kan gjenberegnes og verifiseres i test. `computeSnapshotHash` returnerer en
 * `sha256:<hex>`-streng over den kanoniske representasjonen.
 *
 * Brukes både av byggeskriptet (når snapshotet lages fra en lokalt nedlastet `foods.json`) og av
 * testene (som gjenberegner hashen fra lagret `raw` og sammenligner). Konstituent-arrayet sorteres
 * på `nutrientId` ved generering, så også array-rekkefølgen er forutsigbar.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) return "null";
  const type = typeof value;
  if (type === "number") {
    if (!Number.isFinite(value as number)) {
      throw new Error("Kan ikke kanonisere et ikke-endelig tall.");
    }
    return JSON.stringify(value);
  }
  if (type === "boolean" || type === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (type === "object") {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(",")}}`;
  }
  throw new Error(`Kan ikke kanonisere verdi av type ${type}.`);
}

/** SHA-256 over den kanoniske JSON-representasjonen, prefikset `sha256:`. */
export function computeSnapshotHash(value: unknown): string {
  const hex = createHash("sha256").update(canonicalJson(value), "utf8").digest("hex");
  return `sha256:${hex}`;
}
