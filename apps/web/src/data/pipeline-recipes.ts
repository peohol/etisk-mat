import { Recipe } from "@etisk-mat/domain";
import { loadPipelineCorpus } from "@etisk-mat/repository";
import { findPipelineDir } from "@/data/pipeline-admin";

/**
 * Alle oppskriftene i fil-køen, til utflating av underoppskrifter (ADR 0120) når en oppskrift vurderes før
 * den er i databasen. Også de som er holdt tilbake: retten skal regnes ut fra råvarene uansett. Tom uten køen.
 */
export function pipelineRecipesById(): Map<string, Recipe> {
  const dir = findPipelineDir();
  const byId = new Map<string, Recipe>();
  if (dir === undefined) return byId;
  for (const raw of loadPipelineCorpus(dir).recipes) {
    const parsed = Recipe.safeParse(raw);
    if (parsed.success) byId.set(parsed.data.id, parsed.data);
  }
  return byId;
}
