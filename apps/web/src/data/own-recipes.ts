import path from "node:path";
import { OwnRecipeText } from "@etisk-mat/domain";
import { findPipelineDir, readJsonFile } from "@/data/pipeline-admin";

/** Har eieren rettet teksten til denne oppskriften med et svar (ADR 20261229-tgz1)? */
export function hasOwnerAnswers(candidateId: string, baseDir = findPipelineDir()): boolean {
  if (baseDir === undefined) return false;
  const file = path.join(baseDir, "own-recipes", `${candidateId}.json`);
  return OwnRecipeText.safeParse(readJsonFile(file)).success;
}
