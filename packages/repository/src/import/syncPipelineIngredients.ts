import { Ingredient, Recipe } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { createFixtureIdToUuidMapper, type IdMapper } from "./idMapping";
import type { RawPipelineCorpus } from "./publishedCorpusSeed";
import {
  seedMatvaretabellenTestImport,
  type MatvaretabellenSeedRepositories,
} from "./seedMatvaretabellenTestImport";

/**
 * Overfører NYE ingredienser fra fil-pipelinen til databasen (ADR 0180): utkast uten Matvaretabellen-
 * motpart, og Matvaretabellen-ingredienser `acquire-gaps` har hentet. Agentkøen leser databasen, så uten
 * dette når ingen av dem køen. Bare ingredienser en oppskrift i fil-køen faktisk bruker, tas med, så et
 * utkast som er rettet bort fra oppskriften, ikke blir en oppgave. Bare rader som mangler, legges til: en rad som finnes, endres aldri, og
 * oppskrifter røres ikke. Kjøres på nytt uten bivirkninger, også etter et avbrudd.
 */

export interface SyncPipelineIngredientsResult {
  /** Navnene på ingrediensene som ble lagt til. */
  added: string[];
  /** Ingredienser som ikke ble lagt til fordi en annen ingrediens alt har samme slug. */
  conflicts: string[];
  /** Antall som gjenstår når tiden var ute; neste kall tar resten. */
  remaining: number;
  /** Databasens id-er for utkastene ingen oppskrift i fil-køen bruker lenger. */
  unusedDraftIds: string[];
}

export interface SyncPipelineIngredientsOptions {
  raw: RawPipelineCorpus;
  /** Matvaretabellen-ingrediensene som skal finnes. Standard: hele korpuset. */
  corpus?: readonly Ingredient[];
  mapId?: IdMapper;
  /** Sjekkes før hver ingrediens: `false` stopper, så et kall holder seg innenfor tidsgrensen. */
  hasTimeLeft?: () => boolean;
}

export async function syncPipelineIngredients(
  repositories: MatvaretabellenSeedRepositories,
  options: SyncPipelineIngredientsOptions,
): Promise<SyncPipelineIngredientsResult> {
  const mapId = options.mapId ?? createFixtureIdToUuidMapper();
  const hasTimeLeft = options.hasTimeLeft ?? (() => true);
  const existing = await repositories.ingredients.list();
  const knownIds = new Set(existing.map((ingredient) => ingredient.id));
  const knownSlugs = new Set(existing.map((ingredient) => ingredient.slug));

  const used = new Set([
    ...options.raw.recipes.flatMap((raw) =>
      Recipe.parse(raw).ingredients.map((line) => line.ingredientId),
    ),
    ...(options.raw.adaptedIngredientIds ?? []),
  ]);

  const addDraft = (draft: Ingredient) => () =>
    repositories.ingredients.save({
      ...draft,
      id: mapId(draft.id),
      evidenceIds: draft.evidenceIds.map(mapId),
    });
  const addFromCorpus = (ingredient: Ingredient) => async () => {
    const { persist } = await seedMatvaretabellenTestImport(repositories, {
      mapId,
      retainIngredientIds: new Set([mapId(ingredient.id)]),
    });
    if (persist.errors.length > 0) throw new Error(persist.errors.join("; "));
  };

  // Bare utkast: en publisert ingrediens skal aldri komme inn denne veien.
  const drafts = options.raw.ingredientDrafts
    .map((raw) => Ingredient.parse(raw))
    .filter((draft) => draft.status === "draft");
  const candidates = [
    ...drafts.map((draft) => ({ ingredient: draft, add: addDraft(draft) })),
    ...(options.corpus ?? matvaretabellenImport.ingredients).map((ingredient) => ({
      ingredient,
      add: addFromCorpus(ingredient),
    })),
  ].filter(({ ingredient }) => used.has(ingredient.id) && !knownIds.has(mapId(ingredient.id)));

  const result: SyncPipelineIngredientsResult = {
    added: [],
    conflicts: [],
    remaining: 0,
    unusedDraftIds: drafts.filter(({ id }) => !used.has(id)).map(({ id }) => mapId(id)),
  };
  for (const { ingredient, add } of candidates) {
    if (knownSlugs.has(ingredient.slug)) {
      result.conflicts.push(ingredient.canonicalName);
      continue;
    }
    if (!hasTimeLeft()) {
      result.remaining += 1;
      continue;
    }
    await add();
    knownSlugs.add(ingredient.slug);
    result.added.push(ingredient.canonicalName);
  }
  return result;
}
