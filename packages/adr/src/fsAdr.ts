import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { adrFileName, adrTemplate, newAdrId, parseAdrFileName } from "./adrId";

export const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
export const ADR_DIR = join(REPO_ROOT, "docs", "adr");

export function listAdrFileNames(dir = ADR_DIR): string[] {
  return readdirSync(dir).filter((name) => name.endsWith(".md"));
}

/** Oppretter en ny ADR-fil med konfliktfri ID og returnerer ID og sti. */
export function createAdr(
  title: string,
  options: { now?: Date; dir?: string } = {},
): { id: string; path: string } {
  const now = options.now ?? new Date();
  const dir = options.dir ?? ADR_DIR;
  const taken = new Set(
    listAdrFileNames(dir)
      .map((name) => parseAdrFileName(name)?.id)
      .filter((id): id is string => Boolean(id)),
  );
  // Kollisjon er svært usannsynlig (1 av ~1 million per dag), men sjekk lokalt likevel.
  let id = newAdrId(now);
  while (taken.has(id)) id = newAdrId(now);

  const path = join(dir, adrFileName(id, title));
  if (existsSync(path)) throw new Error(`Filen finnes allerede: ${path}`);
  const dateIso = `${id.slice(0, 4)}-${id.slice(4, 6)}-${id.slice(6, 8)}`;
  writeFileSync(path, adrTemplate(id, title, dateIso), { flag: "wx" });
  return { id, path };
}
