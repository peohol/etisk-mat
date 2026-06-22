import { readFileSync } from "node:fs";

/** Leser og parser en JSON-fil synkront. Delt av snapshot-skriptene (buildSnapshot/enrichSnapshot). */
export function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}
