/**
 * KUN-LESENDE diagnostikk mot et Supabase **dev/test**-prosjekt (ADR 0133-oppfølging).
 *
 * Skriver INGENTING. Leser `ingredients` + `recipes` fra databasen og sammenligner mot det publiserte
 * korpus-seedet (`seed:published-corpus`) for å finne nøyaktig hvilke rader som BLOKKERER seedingen –
 * typisk en eksisterende rad med samme `slug` (unik i skjemaet) men en annen `id` enn den
 * deterministiske UUID-en seeden bruker, slik at den id-nøklede upserten verken kan oppdatere eller
 * sette inn.
 *
 * Bruk (les kun fra miljøet; secrets logges aldri):
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… pnpm inspect:dev-corpus
 *
 * Uten Supabase-env: skriver en tydelig melding og avslutter (ingen feil).
 */
import { appendFileSync } from "node:fs";
import { createSupabaseServerClient } from "../supabase/client";
import { SupabaseIngredientRepository } from "../supabase/ingredientRepository";
import { SupabaseRecipeRepository } from "../supabase/recipeRepository";
import { createFixtureIdToUuidMapper } from "../import/idMapping";
import { prepareMatvaretabellenTestImport } from "../import/seedMatvaretabellenTestImport";
import {
  loadLiveCatalogAllowlist,
  loadPipelineCorpus,
  preparePublishedCorpusSeed,
} from "../import/publishedCorpusSeed";

interface IdSlug {
  id: string;
  slug: string;
}

/** Det seeden VIL skrive (ingrediens-id + slug), remappet til deterministiske UUID-er. */
function intendedIngredients(): IdSlug[] {
  const mapId = createFixtureIdToUuidMapper();
  const mvt = prepareMatvaretabellenTestImport({ mapId }).importData.ingredients;
  const drafts = preparePublishedCorpusSeed(loadPipelineCorpus(), { mapId }).ingredientDrafts;
  return [...mvt, ...drafts].map((ingredient) => ({ id: ingredient.id, slug: ingredient.slug }));
}

function intendedRecipes(): IdSlug[] {
  const mapId = createFixtureIdToUuidMapper();
  // ADR 0157: kun oppskrifter på live-katalog-allowlisten projiseres – speil det seeden faktisk gjør.
  const allowlist = loadLiveCatalogAllowlist();
  return preparePublishedCorpusSeed(loadPipelineCorpus(), { mapId, allowlist }).recipes.map(
    (recipe) => ({
      id: recipe.id,
      slug: recipe.slug,
    }),
  );
}

/** Kollisjoner: en eksisterende rad deler slug med en planlagt rad, men har en ANNEN id. */
function findSlugCollisions(
  intended: IdSlug[],
  existing: IdSlug[],
): { slug: string; intendedId: string; existingId: string }[] {
  const existingBySlug = new Map<string, string>();
  for (const row of existing) existingBySlug.set(row.slug, row.id);
  const collisions: { slug: string; intendedId: string; existingId: string }[] = [];
  for (const want of intended) {
    const existingId = existingBySlug.get(want.slug);
    if (existingId !== undefined && existingId !== want.id) {
      collisions.push({ slug: want.slug, intendedId: want.id, existingId });
    }
  }
  return collisions;
}

const lines: string[] = [];
function out(line: string): void {
  console.log(line);
  lines.push(line);
}

async function main(): Promise<void> {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    out("## DEV-korpus inspeksjon");
    out("");
    out("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY mangler – ingen tilkobling, leser ingenting.");
    flushSummary();
    return;
  }

  let host = url;
  try {
    host = new URL(url).host;
  } catch {
    /* behold rå verdi */
  }

  const client = createSupabaseServerClient({ url, serviceRoleKey });
  const ingredients = await SupabaseIngredientRepository.fromSupabaseClient(client).list();
  const recipes = await SupabaseRecipeRepository.fromSupabaseClient(client).list();

  const existingIngredients: IdSlug[] = ingredients.map((i) => ({ id: i.id, slug: i.slug }));
  const existingRecipes: IdSlug[] = recipes.map((r) => ({ id: r.id, slug: r.slug }));

  const ingredientCollisions = findSlugCollisions(intendedIngredients(), existingIngredients);
  const recipeCollisions = findSlugCollisions(intendedRecipes(), existingRecipes);

  out("## DEV-korpus inspeksjon (KUN LESING)");
  out("");
  out(`- **Mål (Supabase host):** \`${host}\``);
  out(`- **Eksisterende \`ingredients\`:** ${existingIngredients.length}`);
  out(`- **Eksisterende \`recipes\`:** ${existingRecipes.length}`);
  out(`- **Slug-kollisjoner (ingredienser):** ${ingredientCollisions.length}`);
  out(`- **Slug-kollisjoner (oppskrifter):** ${recipeCollisions.length}`);
  out("");

  if (ingredientCollisions.length > 0) {
    out("### Blokkerende ingrediens-kollisjoner (samme slug, annen id)");
    out("| slug | id seeden vil bruke | eksisterende id i DEV |");
    out("| --- | --- | --- |");
    for (const c of ingredientCollisions) {
      out(`| \`${c.slug}\` | \`${c.intendedId}\` | \`${c.existingId}\` |`);
    }
    out("");
  }
  if (recipeCollisions.length > 0) {
    out("### Blokkerende oppskrift-kollisjoner (samme slug, annen id)");
    out("| slug | id seeden vil bruke | eksisterende id i DEV |");
    out("| --- | --- | --- |");
    for (const c of recipeCollisions) {
      out(`| \`${c.slug}\` | \`${c.intendedId}\` | \`${c.existingId}\` |`);
    }
    out("");
  }

  out("### Alle eksisterende ingredienser i DEV (id, slug)");
  out("| id | slug |");
  out("| --- | --- |");
  for (const row of [...existingIngredients].sort((a, b) => a.slug.localeCompare(b.slug))) {
    out(`| \`${row.id}\` | \`${row.slug}\` |`);
  }
  out("");

  if (existingRecipes.length > 0) {
    out("### Alle eksisterende oppskrifter i DEV (id, slug)");
    out("| id | slug |");
    out("| --- | --- |");
    for (const row of [...existingRecipes].sort((a, b) => a.slug.localeCompare(b.slug))) {
      out(`| \`${row.id}\` | \`${row.slug}\` |`);
    }
    out("");
  }

  flushSummary();
}

function flushSummary(): void {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) appendFileSync(summaryPath, `${lines.join("\n")}\n`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
