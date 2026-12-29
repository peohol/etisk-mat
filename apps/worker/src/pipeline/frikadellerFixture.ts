import { cp, mkdir, mkdtemp, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PIPELINE_DIR = fileURLToPath(new URL("../../../../data/pipeline", import.meta.url));
const FIXTURE_DIR = fileURLToPath(
  new URL("./__fixtures__/frikadeller-gamle-steg", import.meta.url),
);

export const FRIKADELLER = {
  recipeId: "recipe-frikadeller-av-kalv-og-svin",
  candidateId: "fc713687-5c4e-4d7b-a72c-5cacbbba6267",
};

/**
 * Kun for tester: en egen kopi av køen med én ferdig oppskrift, frosset 29.12.2026 før stegene ble skrevet om (#959).
 * Oppskriften selv ligger ved testene, så en kjøring kan endre den ekte uten at testene påvirkes. Ingrediensene er de
 * ekte. Kalleren sletter mappen.
 */
export async function createFrikadellerPipeline(): Promise<string> {
  const baseDir = await mkdtemp(path.join(tmpdir(), "frikadeller-"));
  await cp(FIXTURE_DIR, baseDir, { recursive: true });
  for (const dir of ["ingredients", "evidence", "mass-facts"]) {
    await symlink(path.join(PIPELINE_DIR, dir), path.join(baseDir, dir));
  }
  await mkdir(path.join(baseDir, "step-drafts"));
  return baseDir;
}
