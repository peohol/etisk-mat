import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Ingredient, Recipe } from "@etisk-mat/domain";
import { findPipelineDir } from "./pipeline-admin";

/**
 * Leser PUBLISERTE oppskrifter fra den fil-baserte pipeline-køen (`data/pipeline/`, ADR 0053) på
 * BYGGETIDSPUNKTET, slik at web-appen kan vise ekte, kildebelagte oppskrifter pipelinen har ført helt
 * til `published` (ADR 0070) – i stedet for eksempeldata. Robust mot manglende katalog (tom liste).
 *
 * «Supabase som fasit, filer som innboks»: i v1 bor de publiserte oppskriftsutkastene i fil-køen, så vi
 * leser dem her. Når Supabase tar over som visningskilde, byttes denne loaderen ut.
 */

function readJsonFiles(dir: string): unknown[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => {
      try {
        return JSON.parse(readFileSync(path.join(dir, name), "utf8")) as unknown;
      } catch {
        return undefined;
      }
    })
    .filter((value): value is unknown => value !== undefined);
}

export interface PublishedPipelineData {
  /** Oppskrifter med status `published`, validert mot Recipe-skjemaet. */
  recipes: Recipe[];
  /** Ingrediens-utkast pipelinen har laget (for navn/kategori-oppslag i visningen). */
  ingredientDrafts: Ingredient[];
}

/**
 * Bygger visningsdata fra pipeline-køen. `baseDir` kan overstyres i test; ellers søkes repo-rotens
 * `data/pipeline` opp fra arbeidskatalogen.
 */
export function loadPublishedPipelineData(baseDir = findPipelineDir()): PublishedPipelineData {
  if (!baseDir || !existsSync(baseDir)) return { recipes: [], ingredientDrafts: [] };

  const recipes: Recipe[] = [];
  for (const { recipe } of readJsonFiles(path.join(baseDir, "recipes")).map((raw) =>
    typeof raw === "object" && raw !== null ? (raw as { recipe?: unknown }) : { recipe: undefined },
  )) {
    const parsed = Recipe.safeParse(recipe);
    if (parsed.success && parsed.data.status === "published") recipes.push(parsed.data);
  }

  const ingredientDrafts: Ingredient[] = [];
  for (const raw of readJsonFiles(path.join(baseDir, "ingredients"))) {
    const parsed = Ingredient.safeParse(raw);
    if (parsed.success) ingredientDrafts.push(parsed.data);
  }

  return { recipes, ingredientDrafts };
}
