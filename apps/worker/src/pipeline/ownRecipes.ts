import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { OwnRecipeText, ownRecipeVersions, type RecipeCandidate } from "@etisk-mat/domain";
import { OWN_RECIPES_SOURCE_ID } from "@etisk-mat/sources";

/** Eierens svar til egne oppskrifter (`own-recipes/<kandidat-id>.json`, ADR 20261229-tgz1). */
const OWN_RECIPES_DIR = "own-recipes";

export const ownRecipePath = (baseDir: string, candidateId: string): string =>
  path.join(baseDir, OWN_RECIPES_DIR, `${candidateId}.json`);

/** Kandidatene det ligger svar til. */
export async function listOwnRecipeIds(baseDir: string): Promise<string[]> {
  const dir = path.join(baseDir, OWN_RECIPES_DIR);
  if (!existsSync(dir)) return [];
  return (await readdir(dir))
    .filter((file) => file.endsWith(".json"))
    .map((file) => file.slice(0, -".json".length))
    .sort();
}

/** Teksten med eierens svar, `undefined` uten svar, eller alt som må rettes i fila. */
export async function readOwnRecipeText(
  baseDir: string,
  candidate: Pick<RecipeCandidate, "id" | "sourceRecordId">,
): Promise<{ text: string; versions: string[] } | { problems: string[] } | undefined> {
  const file = ownRecipePath(baseDir, candidate.id);
  if (!existsSync(file)) return undefined;
  if (candidate.sourceRecordId !== OWN_RECIPES_SOURCE_ID) {
    return { problems: ["Bare eierens egne oppskrifter kan rettes med et svar fra eieren."] };
  }
  const parsed = OwnRecipeText.safeParse(JSON.parse(await readFile(file, "utf8")));
  if (!parsed.success) {
    return {
      problems: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    };
  }
  if (parsed.data.candidateId !== candidate.id) {
    return { problems: ["Fila gjelder en annen oppskrift enn navnet sier."] };
  }
  const result = ownRecipeVersions(parsed.data);
  return "problems" in result ? result : { ...result, text: result.versions.at(-1)! };
}
