import { Ingredient, Recipe } from "@etisk-mat/domain";
import generated from "./published-recipes.generated.json";

/**
 * Publiserte oppskrifter for web-visningen (ADR 0070/0071). Dataene BAKES inn som et bundlet
 * JSON-modul (`published-recipes.generated.json`, generert av `scripts/sync-published-recipes.mjs`
 * fra `data/pipeline/`), i stedet for å leses fra filsystemet i runtime – det fungerer ikke i Vercels
 * serverless-funksjoner, så dynamiske ruter (oppskriftsliste/-detalj) fikk en tom liste der.
 *
 * Kjør `pnpm --filter @etisk-mat/web sync:recipes` og commit den genererte fila når en ny oppskrift
 * publiseres.
 */

export interface PublishedPipelineData {
  recipes: Recipe[];
  ingredientDrafts: Ingredient[];
}

let cached: PublishedPipelineData | undefined;

export function loadPublishedPipelineData(): PublishedPipelineData {
  if (cached) return cached;
  const source = generated as { recipes?: unknown[]; ingredientDrafts?: unknown[] };
  const recipes = (source.recipes ?? []).flatMap((raw) => {
    const parsed = Recipe.safeParse(raw);
    return parsed.success && parsed.data.status === "published" ? [parsed.data] : [];
  });
  const ingredientDrafts = (source.ingredientDrafts ?? []).flatMap((raw) => {
    const parsed = Ingredient.safeParse(raw);
    return parsed.success ? [parsed.data] : [];
  });
  cached = { recipes, ingredientDrafts };
  return cached;
}
